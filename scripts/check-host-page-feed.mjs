#!/usr/bin/env node
// DOES A HOST AGREE WITH ITSELF?
//
// The check that was missing on 30 December 2026. Two hosts were compared to each other
// (check-feeds-agree, check-hosts-agree) and both said fine, while a reader saw a page stating
// 2,825 postings beside a feed holding 2,824 - on the same host. A host pair agreeing is not
// evidence that either host agrees with itself: two halves built from different generations can
// agree with each other and both be wrong.
//
// So this reads ONE host and compares a number the page STATES against the feed the same host
// SERVES BESIDE IT. It is the pair a reader can see, and it needs no second host to be meaningful.
//
// Usage: node scripts/check-host-page-feed.mjs --host https://apdullah111.github.io/nursegulf
//        node scripts/check-host-page-feed.mjs --self-test
const CASES = [
  {
    name: 'cv postings',
    page: '/cv/',
    feed: '/jobs/index.json',
    /* The sentence the page carries: "2,824 postings across 17 countries". */
    stated(html) {
      const m = /([\d,]+)\s+postings?\s+across\s+([\d,]+)\s+countries?/i.exec(html);
      if (!m) return null;
      return { postings: Number(m[1].replace(/,/g, '')), countries: Number(m[2].replace(/,/g, '')) };
    },
    served(feed) {
      const rows = Array.isArray(feed && feed.countries) ? feed.countries : null;
      if (!rows) return null;
      const postings = rows.reduce((n, c) => n + (Number(c.count) || 0), 0);
      const countries = rows.filter((c) => (Number(c.count) || 0) > 0).length;
      return { postings, countries };
    },
    say(stated, served) {
      return `the page states ${stated.postings} postings across ${stated.countries} countries; the feed it serves beside it holds ${served.postings} across ${served.countries}`;
    },
  },
];

export function compare(cases, readPage, readFeed) {
  const lines = [];
  let bad = 0;
  for (const c of cases) {
    const html = readPage(c.page);
    const feed = readFeed(c.feed);
    if (html == null) { lines.push(`page-feed: FAIL ${c.page} could not be read, so nothing was compared`); bad++; continue; }
    if (feed == null) { lines.push(`page-feed: FAIL ${c.feed} could not be read, so nothing was compared`); bad++; continue; }
    const stated = c.stated(html);
    const served = c.served(feed);
    if (!stated) { lines.push(`page-feed: FAIL ${c.page} states no number this check can read - a check that cannot see a page must not report agreement`); bad++; continue; }
    if (!served) { lines.push(`page-feed: FAIL ${c.feed} has no shape this check can count`); bad++; continue; }
    if (stated.postings !== served.postings || stated.countries !== served.countries) {
      lines.push(`page-feed: DISAGREE ${c.page} with ${c.feed} - ${c.say(stated, served)}`);
      bad++;
      continue;
    }
    lines.push(`page-feed: ok ${c.page} agrees with ${c.feed} - ${c.say(stated, served)}`);
  }
  return { bad, lines };
}

function selfTest() {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });

  const feed = (postings, countries) => ({
    generated_at: 'x',
    countries: Array.from({ length: countries }, (_, i) => ({ code: 'C' + i, count: Math.floor(postings / countries) + (i < postings % countries ? 1 : 0) })),
  });
  const page = (postings, countries) => `<p>2,824 ... actually ${postings.toLocaleString('en-US')} postings across ${countries} countries.</p>`;

  // 1. The ordinary case: the page and the feed beside it say the same thing.
  const agree = compare(CASES, () => page(2824, 17), () => feed(2824, 17));
  check('a page that agrees with its own feed passes', agree.bad === 0 && agree.lines[0].includes('ok'), agree.lines.join(' | '));

  // 2. THE CASE THAT HAPPENED (30 December 2026): a page built from one generation served beside a
  //    feed from the next. This is the planted red case, and it is why this check exists.
  const split = compare(CASES, () => page(2825, 17), () => feed(2824, 17));
  check('a page stating 2,825 beside a feed holding 2,824 is refused, naming both', split.bad === 1 && split.lines[0].includes('2,825') === false && /2825|2,825/.test(split.lines[0]) && /2824|2,824/.test(split.lines[0]), split.lines.join(' | '));

  // 3. A country-count drift alone is a disagreement too: the sentence states both numbers.
  const countries = compare(CASES, () => page(2824, 18), () => feed(2824, 17));
  check('a page stating 18 countries beside a feed holding 17 is refused', countries.bad === 1, countries.lines.join(' | '));

  // 4. A page that cannot be read is a refusal, not a pass - the lesson from the floor guards.
  const unreadable = compare(CASES, () => null, () => feed(2824, 17));
  check('an unreadable page refuses rather than passing', unreadable.bad === 1 && unreadable.lines[0].includes('could not be read'), unreadable.lines.join(' | '));

  // 5. A page with no sentence this check can read is a refusal too: silence is not agreement.
  const silent = compare(CASES, () => '<p>nothing to count here</p>', () => feed(2824, 17));
  check('a page stating no number refuses rather than passing', silent.bad === 1 && silent.lines[0].includes('states no number'), silent.lines.join(' | '));

  // 6. A feed with an unexpected shape refuses.
  const oddFeed = compare(CASES, () => page(2824, 17), () => ({ rows: [] }));
  check('a feed this check cannot count refuses rather than passing', oddFeed.bad === 1, oddFeed.lines.join(' | '));

  for (const r of results) console.log(` ${r.ok ? 'PASS' : 'FAIL'} ${r.name} ${r.detail ? '  ' + r.detail : ''}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`self-test: ${failed ? 'FAIL' : 'PASS'}`);
  return failed ? 1 : 0;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  const hostIdx = args.indexOf('--host');
  if (hostIdx === -1) { console.error('usage: check-host-page-feed.mjs --host <base url> | --self-test'); return 2; }
  const base = args[hostIdx + 1].replace(/\/+$/, '');
  const get = async (path) => {
    try {
      const res = await fetch(base + path, { redirect: 'follow' });
      if (!res.ok) return null;
      return path.endsWith('.json') ? await res.json() : await res.text();
    } catch (e) { return null; }
  };
  const pages = new Map();
  const feeds = new Map();
  for (const c of CASES) {
    pages.set(c.page, await get(c.page));
    feeds.set(c.feed, await get(c.feed));
  }
  const { bad, lines } = compare(CASES, (p) => pages.get(p), (f) => feeds.get(f));
  for (const l of lines) console.log(`${base} ${l}`);
  return bad ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith('check-host-page-feed.mjs')) {
  main().then((rc) => process.exit(rc)).catch((e) => { console.error('page-feed: FAIL', e && e.message); process.exit(2); });
}
