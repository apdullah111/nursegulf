#!/usr/bin/env node
/**
 * Every page, both hosts, what a reader actually gets.
 *
 * check-hosts-agree.sh compares five sampled routes plus the feeds and three named files. That misses
 * the page nobody would catch: one whose reader-visible text differs while the feeds and the named
 * files match. On 26 December a board measured "0 of 258 pages byte-identical" and was right about the
 * bytes and wrong about the site - two hosts building one source produce different hashed chunk names,
 * so the markup can never match byte for byte, and the text always can. This compares the text.
 *
 * What "text" means here: the response with script, style and comment blocks removed, remaining tags
 * removed, whitespace collapsed. That keeps what a reader reads and drops the build's own names.
 *
 * usage: check-hosts-text.mjs [--ref URL] [--cf URL] [--limit N] [--concurrency N] [--self-test]
 * exit 0 every page's text matches, 1 a page differs (named), 2 could not compare (a host did not
 * answer, or the sitemap could not be read) - because a page that could not be fetched is not a page
 * that agrees.
 */
import { execFileSync } from 'node:child_process';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const REF = arg('ref', 'https://apdullah111.github.io/nursegulf');
const CF = arg('cf', 'https://nursegulf.pages.dev');
const LIMIT = Number(arg('limit', '0'));
const CONC = Number(arg('concurrency', '8'));
// One retry, after a pause, before a page is called unreadable - see the note at the pool below.
const RETRY_MS = Number(arg('retry-ms', '2500'));

export function readerText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fetchText(url) {
  const out = execFileSync('curl', ['-sS', '--max-time', '25', '-A', 'NurseGulf-hosts-text', '-H', 'Cache-Control: no-cache', '-w', '\n%{http_code}', url], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const cut = out.lastIndexOf('\n');
  return { body: out.slice(0, cut), status: Number(out.slice(cut + 1).trim()) };
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

async function main() {
  let paths;
  try {
    const { body, status } = fetchText(`${REF}/sitemap.xml?cb=${Date.now()}`);
    if (status !== 200) throw new Error(`sitemap answered ${status}`);
    paths = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(REF, '').replace(/^https?:\/\/[^/]+/, '')).filter(Boolean);
  } catch (e) {
    console.error(`hosts-text: CANNOT RUN - the sitemap could not be read from ${REF}: ${e.message}. Nothing compared is not agreement.`);
    return 2;
  }
  if (!paths.length) { console.error('hosts-text: CANNOT RUN - the sitemap named no pages'); return 2; }
  if (LIMIT > 0) paths = paths.slice(0, LIMIT);

  /* A PAGE THAT DID NOT ANSWER IS NOT A PAGE THAT DISAGREES (27 December 2026). On the 14:08 publish
     github.io answered 503 for /drugs/amphotericin-b while pages.dev answered 200, and the caller read
     the resulting exit 2 as "the two hosts do not serve the same site" and stopped the publish after
     both pushes. A minute later the page answered 200 on both hosts, 17,862 bytes each. We did not know
     whether the hosts agreed about that page; we knew we could not look, and those are different
     statements. So a non-200 is retried once after a pause before it is called unreadable. */
  const results = await pool(paths, CONC, async (p) => {
    const read = () => {
      const cb = `?cb=${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
      const a = fetchText(REF + p + cb);
      const b = fetchText(CF + p + cb);
      return { a, b };
    };
    let { a, b } = read();
    if (a.status !== 200 || b.status !== 200) {
      await new Promise((r) => setTimeout(r, RETRY_MS));
      ({ a, b } = read());
    }
    if (a.status !== 200 || b.status !== 200) return { p, state: 'unreadable', a: a.status, b: b.status };
    return { p, state: readerText(a.body) === readerText(b.body) ? 'same' : 'differs' };
  });

  const differs = results.filter((r) => r.state === 'differs');
  const unreadable = results.filter((r) => r.state === 'unreadable');
  if (unreadable.length) {
    console.error(`hosts-text: CANNOT COMPARE - ${unreadable.length} of ${results.length} pages did not answer 200 on both hosts, after one retry each:`);
    for (const u of unreadable.slice(0, 10)) console.error(`  ${u.p} github.io ${u.a}, pages.dev ${u.b}`);
    console.error('  exit 2: this is the check failing to SEE, not the hosts disagreeing. Nothing here says the page is wrong.');
    return 2;
  }
  if (differs.length) {
    console.error(`hosts-text: FAIL - ${differs.length} of ${results.length} pages read differently on the two hosts:`);
    for (const d of differs.slice(0, 20)) console.error(`  ${d.p}`);
    return 1;
  }
  console.log(`hosts-text: ${results.length} page(s) read identically on both hosts (text, scripts and build names removed)`);
  return 0;
}

if (process.argv.includes('--self-test')) {
  const cases = [];
  const t1 = readerText('<html><script>var a=1</script><p>Hello  world</p><!-- x --></html>');
  cases.push(['script, comment and whitespace are removed', t1 === 'Hello world', t1]);
  const t2 = readerText('<html><script src="/assets/index-AAA.js"></script><p>Hello world</p></html>');
  const t3 = readerText('<html><script src="/assets/index-BBB.js"></script><p>Hello world</p></html>');
  cases.push(['two builds with different chunk names read the same', t2 === t3, [t2, t3]]);
  const t4 = readerText('<p>Hello world</p><p>extra</p>');
  cases.push(['a page with different text does not', t2 !== t4, [t2, t4]]);
  const bad = cases.filter((c) => !c[1]);
  for (const [n, ok, got] of cases) console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : ` - ${JSON.stringify(got)}`}`);
  if (bad.length) { console.log('hosts-text: SELF-TEST FAILED'); process.exit(2); }
  console.log(`hosts-text: self-test passes - ${cases.length} case(s)`);
  process.exit(0);
}

process.exit(await main());
