#!/usr/bin/env node
/**
 * DISCOVERY, NOT VERIFICATION.
 *
 * courses_refresh.py and events_recheck.py re-read the rows the feeds already hold: they can tell you a
 * link still answers, never that something new exists. Until this script there was no pass anywhere in
 * the repo that looked for a course or an event that is not already in the feed - the standing
 * instruction to add new verified items was carried out by nobody, and "nothing new today" and "nobody
 * looked" were the same silence.
 *
 * What this does: for every row in a feed it fetches the page that row points at, reads the links on
 * that page, and reports the ones that are NOT already in the feed as CANDIDATES. It writes them to a
 * review file and never to the feed - one writer per feed, and nothing reaches a page without a person
 * approving it. Every candidate carries the URL it came from and the date it was seen, so an approved
 * row arrives with its evidence rather than needing a second search. Every run also records what it
 * looked at: the providers, the pages read, and the pages that failed - a job that reports only its
 * successes is the same silence in a new place.
 *
 * What it does NOT do: judge whether a candidate is any good. It cannot know a course is free, current,
 * accredited or open to nurses from an anchor tag, and it does not pretend to. That judgement is the
 * review.
 *
 * usage:
 *   node scripts/discover-candidates.mjs --feed public/courses/index.json --section courses \
 *        --out state/discovery/candidates.json [--limit N] [--delay 250]
 *   node scripts/discover-candidates.mjs ... --fixture-dir DIR   # read pages from DIR/<sha1(url)>.html
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const opt = (name, dflt = null) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : dflt;
};
const flag = (name) => args.includes(name);

const FEED = opt('--feed');
const SOURCES = opt('--sources');   // a listing of dated, online-first pages to sweep instead of a feed
const SECTION = opt('--section');
const OUT = opt('--out', 'state/discovery/candidates.json');
const LIMIT = Number(opt('--limit', '0')) || 0;
const DELAY = Number(opt('--delay', '250'));
const FIXTURE = opt('--fixture-dir');
const TIMEOUT = Number(opt('--timeout', '20000'));

// The usage check lives in a function, not at the top of the file: importing this module to test
// alreadyInFeed() must not exit the importer.
function requireArgs() {
  if ((FEED && SECTION) || SOURCES) return;
  console.error('usage: discover-candidates.mjs --feed <feed.json> --section <courses|events> [--out file] [--limit N] [--fixture-dir DIR]');
  console.error('   or: discover-candidates.mjs --sources scripts/discovery-sources.json --out state/discovery/candidates.json');
  process.exit(2);
}

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';

/** URLs are compared, not trusted: fragment off, trailing slash off, host and scheme lowercased. */
export function normalise(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    x.hostname = x.hostname.toLowerCase();
    let s = x.toString();
    if (s.endsWith('/') && x.pathname !== '/') s = s.slice(0, -1);
    return s;
  } catch {
    return null;
  }
}

/** Words that are navigation, not a course or an event. Kept short and literal on purpose. */
const NAV = new Set([
  'home', 'login', 'log in', 'sign in', 'sign up', 'register', 'contact', 'contact us', 'about',
  'about us', 'privacy', 'privacy policy', 'terms', 'terms of use', 'cookies', 'cart', 'basket',
  'search', 'menu', 'close', 'next', 'previous', 'back', 'more', 'read more', 'learn more', 'view all',
  'see all', 'all courses', 'all events', 'catalogue', 'catalog', 'shop', 'account', 'my account',
  'subscribe', 'newsletter', 'donate', 'careers', 'news', 'blog', 'help', 'faq', 'sitemap', 'accessibility',
]);

const decode = (s) => s
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
  .replace(/\s+/g, ' ').trim();

/** Anchors, with their text, in document order. No dependency: these pages are ordinary HTML. */
export function anchors(html, pageUrl) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    const href = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    if (!href) continue;
    const raw = decode(href[2] ?? href[3] ?? href[4] ?? '');
    if (!raw || raw.startsWith('#') || /^(mailto|tel|javascript):/i.test(raw)) continue;
    let abs;
    try { abs = new URL(raw, pageUrl).toString(); } catch { continue; }
    const text = decode((m[2] || '').replace(/<[^>]*>/g, ' '));
    out.push({ url: abs, text });
  }
  return out;
}

/**
 * THE MANUAL PATH'S DEDUPE. The sweep diffs against the feed by normalised URL; a person holding a page
 * does not, which is how a course the feed had held since 9 December was proposed as new on 21 December.
 * Anything a person proposes by hand should go through this first, with the same normalise().
 */
export function alreadyInFeed(url, feedDoc) {
  const n = normalise(url);
  if (!n) return false;
  for (const r of [...(feedDoc.courses || []), ...(feedDoc.events || [])]) {
    for (const u of [r.url, r.direct_link, r.apply_url, r.info_url]) {
      if (u && normalise(u) === n) return true;
    }
  }
  return false;
}

/** A link is a candidate when it is new, on the same site, and reads like a title rather than a menu. */
export function looksLikeCandidate({ text, url, rowUrl, known }) {
  // A URL with a space, a quote or a plus in it is a JavaScript fragment this parser picked out of a
  // template, not a link a person could follow. One of the first run's candidates was exactly that.
  if (/[\s'"+]/.test(url) || /esc\(|String\(|\$\{/.test(text || '')) return false;
  const n = normalise(url);
  if (!n || known.has(n)) return false;
  const a = new URL(url);
  const b = new URL(rowUrl);
  if (a.hostname.replace(/^www\./, '') !== b.hostname.replace(/^www\./, '')) return false;
  if (/\/(login|signin|sign-in|register|account|cart|basket|search|contact|about|privacy|terms|faq)(\/|$)/i.test(a.pathname)) return false;
  const t = (text || '').trim();
  if (t.length < 12 || t.length > 160) return false;
  if (NAV.has(t.toLowerCase())) return false;
  if (!/[a-z]{4}/i.test(t)) return false;
  // A LISTING, NOT A FOOTER. The first hand run over the eleven event pages returned 82 "candidates",
  // most of them footer furniture - "Accessibility Overview", "Privacy & Legal Policies", "Board of
  // Directors". A review list that is nine-tenths navigation is not a review list. So a candidate must
  // also read like a course or an event, in its path or in its words.
  const LISTING_PATH = /(course|courses|event|events|webinar|program|programme|conference|congress|symposium|workshop|training|module|series|class|curriculum|education|certificate|cpd|ceu|lecture|seminar)/i;
  const LISTING_WORD = /(course|webinar|conference|congress|symposium|workshop|training|series|programme|program|certificate|masterclass|module|lecture|seminar|cpd|ceu|class|session|summit|forum)/i;
  if (!LISTING_PATH.test(a.pathname) && !LISTING_WORD.test(t)) return false;
  return true;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);

async function fetchPage(url) {
  if (FIXTURE) {
    const p = path.join(FIXTURE, `${sha1(url)}.html`);
    if (!fs.existsSync(p)) throw new Error(`no fixture for ${url}`);
    return fs.readFileSync(p, 'utf8');
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8' }, signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const ct = r.headers.get('content-type') || '';
    if (ct && !/html|xml|text/i.test(ct)) throw new Error(`content-type ${ct}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

function rowsOf(doc, section) {
  if (section === 'courses') return doc.courses || [];
  if (section === 'events') return doc.events || [];
  throw new Error(`unknown section ${section}`);
}

const rowUrl = (row, section) => (section === 'courses' ? row.url : (row.direct_link || row.url));

async function main() {
  const doc = JSON.parse(fs.readFileSync(FEED, 'utf8'));
  let rows = rowsOf(doc, SECTION).filter((r) => rowUrl(r, SECTION));
  if (LIMIT) rows = rows.slice(0, LIMIT);

  const known = new Set();
  for (const r of rowsOf(doc, SECTION)) {
    for (const u of [r.url, r.direct_link, r.accreditation_url, r.apply_url, r.info_url]) {
      const n = u && normalise(u);
      if (n) known.add(n);
    }
  }

  const providers = new Set();
  const pagesRead = [];
  const pagesFailed = [];
  const candidates = [];

  for (const row of rows) {
    const url = rowUrl(row, SECTION);
    providers.add((row.provider || row.organiser || new URL(url).hostname).toString());
    try {
      const html = await fetchPage(url);
      pagesRead.push(url);
      for (const a of anchors(html, url)) {
        if (!looksLikeCandidate({ text: a.text, url: a.url, rowUrl: url, known })) continue;
        candidates.push({
          section: SECTION,
          title: a.text,
          url: a.url,
          found_on: url,
          provider: row.provider || row.organiser || null,
          related_row: row.id,
          seen: today(),
        });
      }
    } catch (e) {
      pagesFailed.push({ url, row: row.id, reason: String(e.message || e) });
    }
    if (DELAY) await sleep(DELAY);
  }

  // One candidate per URL: the same link often appears on several pages of one provider.
  const seen = new Set();
  const unique = candidates.filter((c) => {
    const n = normalise(c.url);
    if (!n || seen.has(n)) return false;
    seen.add(n);
    return true;
  });

  const report = {
    generated_at: new Date().toISOString(),
    section: SECTION,
    feed: FEED,
    what_this_is:
      'Candidates for review, never the feed. Each carries the page it was found on and the date it was seen. Nothing here reaches a page until a person approves it.',
    // THE TWO LIMITS, WRITTEN WHERE THE OUTPUT IS READ RATHER THAN IN A MESSAGE SOMEWHERE.
    // 1. A candidate is LINK-LEVEL. It is a link that exists on a page and is not in the feed; it has
    //    not been checked for being free, accredited, current or open to nurses. That check is the
    //    review, and until it has happened a candidate is a lead, not a listing.
    // 2. A run that finds NOTHING still reports what it read - looked_at below is written on every
    //    run, including one with zero candidates, so "nothing new" and "nobody looked" never look
    //    alike.
    limits: {
      link_level_until_verified:
        'a candidate is a link on a page that the feed does not hold; it has not been checked for being free, accredited, current or open to nurses',
      verified_by:
        'a person or lane reading the candidate page for those four things before anything is added to a feed',
      a_quiet_run_still_reports:
        'looked_at is written on every run, including one with zero candidates, so a quiet day is not a silence',
      a_hand_verified_item_is_still_diffed:
        'a person reading a listing page and proposing an item by hand must diff it against the feed by normalised URL first - on 21 December a hand-read item was proposed that the feed had held since 9 December, because the sweep had the dedupe and the manual path had none',
    },
    looked_at: {
      rows: rows.length,
      pages_read: pagesRead.length,
      pages_failed: pagesFailed.length,
      providers: [...providers].sort(),
      failed: pagesFailed,
    },
    counts: { candidates: unique.length },
    candidates: unique,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  let merged = report;
  if (fs.existsSync(OUT)) {
    // The two sections write the same file; keep the other section's last run rather than dropping it.
    try {
      const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
      merged = { ...prev, [SECTION]: report };
    } catch { merged = { [SECTION]: report }; }
  } else {
    merged = { [SECTION]: report };
  }
  fs.writeFileSync(OUT, JSON.stringify(merged, null, 1) + '\n');

  console.log(`discover-candidates ${SECTION}: ${rows.length} row(s), ${pagesRead.length} page(s) read, ${pagesFailed.length} failed, ${unique.length} candidate(s) -> ${OUT}`);
  if (pagesRead.length === 0) {
    console.error('discover-candidates: reached no page at all, which is a bad day and not news about the feed');
    process.exit(1);
  }
}

/**
 * THE LISTING SWEEP. The feed sweep above reads the pages the feeds already point at, which finds
 * catalogues and footers. This reads a declared list of dated, online-first listings instead, and
 * reports what is on them that the feeds do not hold. Same rule as everywhere else: candidates for
 * review, never the feed, each with the page it came from and the date it was seen.
 */
async function sweepSources() {
  const spec = JSON.parse(fs.readFileSync(SOURCES, 'utf8'));
  const lists = spec.sources || [];
  const known = new Set();
  for (const feedPath of ['public/courses/index.json', 'public/events/index.json']) {
    if (!fs.existsSync(feedPath)) continue;
    const d = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
    for (const r of [...(d.courses || []), ...(d.events || [])]) {
      for (const u of [r.url, r.direct_link, r.apply_url, r.info_url]) {
        const n = u && normalise(u);
        if (n) known.add(n);
      }
    }
  }
  const read = [];
  const failed = [];
  const candidates = [];
  for (const src of lists) {
    try {
      const html = await fetchPage(src.url);
      read.push(src.url);
      for (const a of anchors(html, src.url)) {
        if (!looksLikeCandidate({ text: a.text, url: a.url, rowUrl: src.url, known })) continue;
        candidates.push({
          section: src.kind === 'events' ? 'events' : 'courses',
          title: a.text, url: a.url, found_on: src.url, provider: src.name,
          related_row: null, seen: today(), source_kind: src.kind,
        });
      }
    } catch (e) {
      failed.push({ url: src.url, source: src.name, reason: String(e.message || e) });
    }
    if (DELAY) await sleep(DELAY);
  }
  const seen = new Set();
  const unique = candidates.filter((c) => {
    const n = normalise(c.url);
    if (!n || seen.has(n)) return false;
    seen.add(n);
    return true;
  });
  const report = {
    generated_at: new Date().toISOString(),
    mode: 'listing-sweep',
    what_this_is:
      'Candidates for review, never the feed. Each carries the listing it was found on and the date it was seen. Nothing here reaches a page until a person approves it.',
    limits: {
      link_level_until_verified:
        'a candidate is a link on a listing page that the feeds do not hold; it has not been checked for being free, accredited, current, online or open to nurses',
      verified_by: 'a person or lane reading the candidate page for those things before anything is added to a feed',
      a_quiet_run_still_reports:
        'looked_at is written on every run, including one with zero candidates, so a quiet night is not a silence',
    },
    looked_at: { sources: lists.length, pages_read: read.length, pages_failed: failed.length, read, failed },
    counts: { candidates: unique.length },
    candidates: unique,
  };
  let merged;
  try { merged = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { merged = {}; }
  merged['listing_sweep'] = report;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(merged, null, 1) + '\n');
  console.log(`discover-candidates listing sweep: ${read.length}/${lists.length} listing(s) read, ${failed.length} failed, ${unique.length} candidate(s) -> ${OUT}`);
  if (read.length === 0) {
    console.error('discover-candidates: reached no listing at all, which is a bad day and not news about the world');
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  requireArgs();
  const entry = SOURCES ? sweepSources() : main();
  entry.catch((e) => { console.error('discover-candidates:', e.message); process.exit(1); });
}
