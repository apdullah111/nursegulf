#!/usr/bin/env node
/*
 * Does the site answer for it?
 *
 * The tree being right is not the same as the site being right. A page removed from the tree can
 * still answer 200 from Cloudflare's edge cache for hours: the plain URL is served from the edge,
 * and the same URL with a query string the edge has never seen goes to the origin and 404s. That
 * pair is the whole test, and it is cheap enough to run on every publish.
 *
 *   node check-served-probe.mjs --base https://nursegulf.pages.dev --paths a.html b.html
 *   node check-served-probe.mjs --base https://nursegulf.pages.dev --sitemap
 *   node check-served-probe.mjs --base ... --paths-file /tmp/retired.txt --json
 *
 * Each path is fetched twice, once as written and once with ?ngcachebust=<timestamp>, redirects not
 * followed. If the two disagree the page is being served from an edge copy that no longer exists at
 * the origin. A cache-buster that agrees with the plain answer is the only evidence that the answer
 * is the origin's.
 *
 * Two classes of path, and they are not the same claim:
 *   --sitemap and --paths-file are the published surface. A disagreement there blocks the publish.
 *   --retired-file is the withdrawn pages, which are absent from the sitemap by design. A
 *     disagreement there is reported and does not block: a host can keep serving a withdrawn page
 *     from an edge copy we have no lever to clear, and stopping every publish on it would stop the
 *     site improving until the host is changed. The report names the paths so nobody has to guess.
 *
 * Exit codes: 0 nothing on the published surface disagreed, 1 the published surface disagreed,
 * 2 the probe could not run.
 */

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);

const BASE = (opt('base') || 'https://nursegulf.pages.dev').replace(/\/+$/, '');
const JSON_OUT = flag('json');
const CONCURRENCY = Number(opt('concurrency', '8'));
const TIMEOUT_MS = Number(opt('timeout-ms', '20000'));
const BUST = `ngcachebust=${Date.now()}`;

let paths = [];
if (flag('sitemap')) {
  const res = await fetch(`${BASE}/sitemap.xml`, { redirect: 'manual' });
  const xml = await res.text();
  if (res.status !== 200) {
    console.error(`probe: sitemap answered ${res.status}, so there is nothing to probe`);
    process.exit(2);
  }
  paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  paths = paths.map((u) => (u.startsWith(BASE) ? u.slice(BASE.length) || '/' : u));
}
const retiredFile = opt('retired-file');
const retired = [];
if (retiredFile) {
  const fs = await import('node:fs');
  const lines = fs.readFileSync(retiredFile, 'utf8').split('\n');
  for (const line of lines) { const t = line.trim(); if (t && !t.startsWith('#')) retired.push(t); }
}
const file = opt('paths-file');
if (file) {
  const fs = await import('node:fs');
  paths.push(...fs.readFileSync(file, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
}
const inline = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !args[i - 1].includes('=')));
paths.push(...inline);
paths = [...new Set(paths.filter((p) => p && !p.startsWith('--')))];

if (!paths.length && !retired.length) {
  console.error('probe: no paths given (--sitemap, --paths-file, --retired-file or bare paths)');
  process.exit(2);
}

const urlFor = (p, busted) => {
  const u = /^https?:\/\//.test(p) ? p : `${BASE}${p.startsWith('/') ? '' : '/'}${p}`;
  return busted ? `${u}${u.includes('?') ? '&' : '?'}${BUST}` : u;
};

async function status(url) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { redirect: 'manual', signal: ac.signal, headers: { 'cache-control': 'no-cache' } });
      const ray = res.headers.get('cf-ray') || '';
      return { status: res.status, cache: res.headers.get('cf-cache-status') || '', colo: ray.includes('-') ? ray.split('-').pop() : '' };
    } catch (e) {
      if (attempt === 1) return { status: 0, cache: '', error: String(e && e.message ? e.message : e) };
    } finally {
      clearTimeout(timer);
    }
  }
  return { status: 0, cache: '', error: 'unreachable' };
}

async function probe(list, klass) {
  const rows = [];
  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const p = list[cursor++];
      const plain = await status(urlFor(p, false));
      const busted = await status(urlFor(p, true));
      rows.push({ path: p, klass, plain: plain.status, busted: busted.status, cache: plain.cache, colo: plain.colo || '', error: busted.error });
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
  return rows;
}
const blockingRows = paths.length ? await probe(paths, 'published') : [];
const retiredRows = retired.length ? await probe([...new Set(retired)], 'retired') : [];
const rows = [...blockingRows, ...retiredRows].sort((a, b) => (a.path < b.path ? -1 : 1));

const disagree = rows.filter((r) => r.plain !== r.busted);
const blocking = disagree.filter((r) => r.klass === 'published');
const reporting = disagree.filter((r) => r.klass === 'retired');
const tally = {};
for (const r of rows) {
  const k = `${r.klass}:${r.plain}/${r.busted}`;
  tally[k] = (tally[k] || 0) + 1;
}

if (JSON_OUT) {
  console.log(JSON.stringify({ base: BASE, probed: rows.length, disagree: disagree.length, blocking: blocking.length, reported: reporting.length, tally, rows }, null, 1));
} else {
  const colos = [...new Set(rows.map((r) => r.colo).filter(Boolean))].join(',') || 'unknown';
  console.log(`probe: ${rows.length} path(s) on ${BASE} from edge ${colos}, plain/cache-busted status tally ${JSON.stringify(tally)}`);
  console.log(`probe: a stale edge copy is per-point-of-presence, so this count is this vantage's, not the site's`);
  for (const r of disagree) {
    console.log(`  DISAGREES ${r.path}: plain ${r.plain}${r.cache ? ` (cf-cache ${r.cache})` : ''}, cache-busted ${r.busted}`);
  }
  const errors = rows.filter((r) => r.error);
  for (const r of errors.slice(0, 10)) console.log(`  UNREACHABLE ${r.path}: ${r.error}`);
  if (reporting.length) {
    console.log(`probe: REPORT, ${reporting.length} withdrawn path(s) still answer from a stale copy on ${BASE}; this does not block a publish`);
  }
  console.log(blocking.length
    ? `probe: FAIL, ${blocking.length} published path(s) answer differently with a cache-buster`
    : 'probe: OK, every published path answers the same with and without a cache-buster');
}
process.exit(blocking.length ? 1 : 0);
