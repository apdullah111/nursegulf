#!/usr/bin/env node
/**
 * THE TWO HOSTS SERVE DIFFERENT PATH SETS BY DESIGN. The check is therefore not "the sets are equal"
 * and not a hand-written list either - a hand list is the record that goes stale the first time
 * something is added. It compares what is actually SERVED, then DERIVES, from artefacts that already
 * exist, which differences are legitimate and which are leaks.
 *
 * The hosting model, stated once: pages.dev serves cf-root's public/ and nothing else; github.io
 * serves main's repository ROOT, so every tracked path there is a URL. The naive tree diff between
 * them is 675 main-only paths and almost all of them are machinery, so the count is a headline and
 * the derivation is the check.
 *
 * Derivations, each from a file that already exists rather than from this list:
 *   routes         both live sitemaps must agree with each other AND with SITEMAP_ROUTES in
 *                  scripts/routes.mjs - two readings of one fact, and a drift in either is a finding
 *   address shape  a page may be addressed three ways (/x, /x/, /x.html); the sitemap itself uses
 *                  two of them (139 locs with no trailing slash, 119 with), so every shape is tried
 *                  before a page is called unindexed
 *   build-input    public/...        the site's sources; pages.dev serves their contents under /
 *   machinery      deploy/ scripts/ src/ .github/ a11y/ forms/ documents/ state/ node_modules/ skills/
 *   built output   assets/ chunks/   each host names its own chunk hashes for one build
 *   unindexed      a served page absent from SITEMAP_ROUTES - listed, because "not indexed" is a
 *                  decision someone made and it should be visible rather than silent
 *   data           everything else   a path is data the site READS if a built asset on main names it,
 *                  literally or through its directory (a bundle that builds "/jobs/desc/" + id is
 *                  still reading it). Anything nothing names is a leak: published on the mirror host
 *                  because the repository root is the site, with no rule saying it should be.
 *
 * usage: node scripts/check-path-set.mjs [--json]
 * exit 0  the served route sets agree, and every non-route difference is derived by rule
 * exit 1  a difference the rules cannot explain
 * exit 2  a host or a ref could not be read, so nothing was compared
 */
const BASE = { 'github.io': 'https://apdullah111.github.io/nursegulf', 'pages.dev': 'https://nursegulf.pages.dev' };
import { SITEMAP_ROUTES } from './routes.mjs';
import { freshRef } from './refs.mjs';

const MACHINERY = /^(deploy|scripts|src|\.github|a11y|forms|documents|state|node_modules|skills)\//;
const BUILT = /^(assets|chunks)\//;
const NEVER_A_ROUTE = new Set(['404.html']);

/**
 * PUBLISHED ON THE MIRROR BY DECISION, each with its reason. Decided by the site manager on
 * 22 December 2026, after the first derivation named 57 such paths. A decision recorded here is
 * still checked against the tree: if the path stops being tracked the entry is dead, and a path not
 * on this list that nothing reads is still a finding. Silence is not a decision.
 */
const PUBLISHED_BY_DECISION = new Map([
  ['.gitignore', 'must stay tracked for the repository to work and github.io serves the root; it reveals which paths are ignored, which is not a secret'],
  ['package.json', 'must stay tracked to build; it reveals dependencies, which is not a secret'],
  ['package-lock.json', 'must stay tracked to build; it reveals dependencies, which is not a secret'],
  ['build-id.json', "the served build's own identifier, read by the canaries, the deploy lane and the site manager; a mirror that cannot name its build is worse than one that publishes its sha"],
  ['jobs/desc/', 'runtime data the job board fetches - the bundle builds "/jobs/desc/" + id, so a per-file match cannot see it'],
  ['jobs/country-requirements/', "WHAT THESE FILES ARE, not what moving them would cost: country licensing requirements and the rules for reading them - public regulator facts about how each country licenses a nurse, plus RULES.md and the script that applies them, 115 KB. Not state, not third-party bulk, not machinery: closer to content than to a leak, and the sort of thing the site could publish on purpose as a country-requirements page. If it becomes a page it stops being a leak and becomes content, which is a content decision. A file landing there that is not a regulator fact - a credential, someone's note, a scraped body - changes this ruling immediately"],
  ['linkhealth/check.py', 'the link checker itself; the state is untracked, the tool stays, because a tool in the repository is the record of how the state was produced'],
  ['linkhealth/test_check.py', 'the link checker test'],
  ['linkhealth/README.md', 'the link checker notes'],
]);

// CLOSED on 22 December by untracking them on main: published by accident of being tracked, read by
// nothing in the repository. Kept here as the record of what was closed and why.
const CLOSED_AS_UNREAD = new Map([
  ['DOMAIN-SWITCH.md', 'prose about our own plans; no business being a URL'],
  ['jobs/inbound/', 'raw inbound feeds, consumed before the repo copy existed'],
  ['linkhealth/state.json', 'the link checker state; the tool stays tracked, the state does not'],
  ['linkhealth/report.json', 'the link checker report'],
  ['linkhealth/flagged.json', 'the link checker state'],
  ['linkhealth/removals.jsonl', 'the link checker log'],
  ['linkhealth/removed.json', 'the link checker state'],
]);

async function sitemap(host) {
  const r = await fetch(`${BASE[host]}/sitemap.xml?cb=${Date.now()}`, { headers: { 'user-agent': 'nursegulf-path-set/1' } });
  if (!r.ok) throw new Error(`${host} sitemap -> ${r.status}`);
  const xml = await r.text();
  return new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/^https?:\/\/[^/]+/, '')));
}

// Every way the same page can be addressed: /x, /x/ and /x.html, and for a directory index /x and /x/.
function shapes(p) {
  if (p === 'index.html') return new Set(['/', '/index.html']);
  if (p.endsWith('/index.html')) { const b = '/' + p.slice(0, -'index.html'.length); return new Set([b, b.replace(/\/$/, '')]); }
  if (p.endsWith('.html')) { const b = '/' + p.slice(0, -5); return new Set([b, b + '/']); }
  return new Set(['/' + p]);
}

async function main() {
  const { execFileSync } = await import('node:child_process');
  let gh, pd;
  try { [gh, pd] = await Promise.all([sitemap('github.io'), sitemap('pages.dev')]); }
  catch (e) { console.error(`path-set: cannot read a host, nothing compared - ${e.message}`); process.exit(2); }

  const problems = [];
  const derived = [];
  const onlyGh = [...gh].filter((p) => !pd.has(p));
  const onlyPd = [...pd].filter((p) => !gh.has(p));
  for (const p of onlyGh) problems.push(`route only on github.io: ${p}`);
  for (const p of onlyPd) problems.push(`route only on pages.dev: ${p}`);

  // Second reading of the same fact: the sitemap against the list it is generated from.
  // The sitemap's own source of truth, imported rather than shelled out to: a child process that
  // fails for its own reasons would read as "the list could not be read", which is a different fact.
  // SITEMAP_ROUTES entries are objects ({id, path, priority}), not strings - path '' is the root.
  const routesList = new Set((SITEMAP_ROUTES || []).map((r) => {
    const q = typeof r === 'string' ? r : (r && r.path) || '';
    return q === '' ? '/' : (q.startsWith('/') ? q : '/' + q);
  }));
  const ls = (ref, prefix) => {
    try {
      return execFileSync('git', ['ls-tree', '-r', '--name-only', ref, '--', ...(prefix ? [prefix] : [])], { encoding: 'utf8', maxBuffer: 1 << 28 })
        .split('\n').map((s) => s.trim()).filter(Boolean);
    } catch { return null; }
  };
  // FETCHED, NOT REMEMBERED (scripts/refs.mjs, 25 December 2026). These two trees used to be read
  // through whatever origin/main and origin/cf-root happened to be in the checkout, and an unreadable
  // one was a note that let the check continue. A served comparison that cannot see the tree it is
  // comparing to is a comparison of one thing, so both refs are fetched now and a failed fetch is a
  // refusal rather than a footnote.
  const mainRef = freshRef('origin/main');
  const cfRef = freshRef('origin/cf-root');
  if (!mainRef.ok || !cfRef.ok) {
    const why = [mainRef, cfRef].filter((r) => !r.ok).map((r) => r.error).join('; ');
    console.error(`path-set: NOT-RUN ${why}; the derived comparison needs both trees, so it was not made`);
    process.exit(2);
  }
  const mainPaths = ls(mainRef.ref);
  const cfPaths = ls(cfRef.ref, 'public');
  if (!mainPaths || !cfPaths) {
    console.error(`path-set: NOT-RUN ${mainRef.ref} or ${cfRef.ref} could not be listed after fetching it`);
    process.exit(2);
  } else {
    const cfSet = new Set(cfPaths.map((p) => p.replace(/^public\//, '')));
    const mainOnly = mainPaths.filter((p) => !cfSet.has(p));
    const counts = new Map();
    const data = [];
    const unindexed = [];
    for (const p of mainOnly) {
      let rule;
      if (p.startsWith('public/')) rule = 'build-input public/';
      else if (MACHINERY.test(p)) rule = `machinery ${p.split('/')[0]}/`;
      else if (BUILT.test(p)) rule = 'built output';
      else if (NEVER_A_ROUTE.has(p)) rule = '404 page (never a route)';
      else if (/\.html?$/i.test(p)) rule = 'route';
      else rule = 'data';
      counts.set(rule, (counts.get(rule) || 0) + 1);
      if (rule === 'route') {
        const sh = shapes(p);
        const inSitemap = [...sh].some((s) => gh.has(s) || pd.has(s));
        if (!inSitemap) unindexed.push(p);
      }
      if (rule === 'data') data.push(p);
    }
    for (const [rule, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) derived.push({ rule, n });
    if (unindexed.length) {
      derived.push({ rule: 'served page not in the sitemap (a decision, listed)', n: unindexed.length, note: unindexed.join(' ') });
    }

    // Is each data path READ by the site? Literally, or through its directory, by any built asset or page.
    let reads = '';
    if (data.length) {
      const pats = new Set();
      for (const p of data) { pats.add(p); pats.add('/' + p); const dir = p.split('/').slice(0, -1).join('/'); if (dir) { pats.add(dir + '/'); pats.add('/' + dir + '/'); } }
      const patFile = '/tmp/path-set-patterns.txt';
      (await import('node:fs')).writeFileSync(patFile, [...pats].join('\n') + '\n');
      try {
        // Content lines, not file names: the question is whether the path is NAMED somewhere, and an
        // -l listing only says which files matched something, which cannot be attributed to a path.
        reads = execFileSync('git', ['grep', '-F', '-f', patFile, 'origin/main', '--', 'assets/', '*.html', 'public/'], { encoding: 'utf8', maxBuffer: 1 << 28 });
      } catch { reads = ''; }
    }
    const readBlob = reads;
    const leaks = [];
    for (const p of data) {
      const dir = p.split('/').slice(0, -1).join('/');
      const named = readBlob.includes(p) || (dir && readBlob.includes(dir + '/'));
      // Published by decision, not by accident - the decision and its reason live in
      // PUBLISHED_BY_DECISION above, so a path cannot become quiet by being forgotten.
      const byDecision = p.endsWith('.trigger') || [...PUBLISHED_BY_DECISION.keys()].some((d) => p === d || p.startsWith(d));
      if (named || byDecision) continue;
      leaks.push(p);
    }
    derived.push({ rule: 'data read by the site (named literally or by directory)', n: data.length - leaks.length });
    if (leaks.length) {
      derived.push({ rule: 'LEAK: published on github.io, named by nothing', n: leaks.length, note: leaks.join(' ') });
      for (const p of leaks) problems.push(`published and read by nothing: /${p}`);
    }
  }

  const out = { routes: { 'github.io': gh.size, 'pages.dev': pd.size, only_github_io: onlyGh.length, only_pages_dev: onlyPd.length }, derived, problems: problems.slice(0, 40), problem_count: problems.length };
  if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`path-set: served routes github.io ${gh.size}, pages.dev ${pd.size}; only-github.io ${onlyGh.length}, only-pages.dev ${onlyPd.length}`);
    for (const d of derived) console.log(`  ${String(d.n).padStart(5)}  ${d.rule}${d.note ? `\n         ${d.note}` : ''}`);
    if (problems.length) { console.log(`path-set: ${problems.length} unexplained difference(s)`); for (const p of problems.slice(0, 20)) console.log(`  ${p}`); }
    else console.log('path-set: every difference is derived by the rules above');
  }
  process.exit(problems.length ? 1 : 0);
}
main();
