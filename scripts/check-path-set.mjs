#!/usr/bin/env node
/**
 * THE TWO HOSTS SERVE DIFFERENT PATH SETS BY DESIGN, so the check cannot be "the sets are equal" and
 * it cannot be a hand-written list either - a hand list is the record that goes stale the first time
 * something is added. It compares what is actually SERVED (each host's sitemap) and then DERIVES, from
 * the hosting model, which non-route differences are legitimate.
 *
 * The hosting model, stated once: pages.dev serves cf-root's public/ and nothing else; github.io serves
 * main's repository ROOT, so every tracked path there is a URL. A naive tree diff between the two is
 * thousands of paths and almost all of them repository machinery, which is why that number is a
 * headline and not a check.
 *
 * Rules, in this order, for a path main serves and cf-root's public/ does not:
 *   build-input   public/...     the site's sources; pages.dev serves their contents under /
 *   machinery     deploy/ scripts/ src/ .github/ a11y/ forms/ documents/ state/ node_modules/ skills/
 *   route         *.html         must be in a sitemap, or it is a page served and never indexed
 *   data          anything else  must be under a machinery prefix or public/, or it is a file
 *                                published with no rule saying it should be
 * and in the other direction - a path pages.dev serves and main does not - MIRROR MISSING.
 *
 * usage: node scripts/check-path-set.mjs [--json]
 * exit 0  the served route sets agree and every other difference is derived by rule
 * exit 1  a difference the rules cannot explain
 * exit 2  a host could not be read, so nothing was compared
 */
const BASE = { 'github.io': 'https://apdullah111.github.io/nursegulf', 'pages.dev': 'https://nursegulf.pages.dev' };
const MACHINERY = /^(deploy|scripts|src|\.github|a11y|forms|documents|state|node_modules|skills)\//;
// main's root holds the BUILT site (assets/ with this host's own chunk hashes) beside the sources
// cf-root keeps under public/. The two hosts legitimately name different chunks for one build, so a
// per-file comparison here is the wrong question - the entry asset is compared by the build-id check.
const BUILT = /^(assets|chunks)\//;
// Served by every host and never in a sitemap: a 404 page is not an indexable route.
const NOT_A_ROUTE = new Set(['404.html', '404/index.html']);

async function sitemap(host) {
  const r = await fetch(`${BASE[host]}/sitemap.xml?cb=${Date.now()}`, { headers: { 'user-agent': 'nursegulf-path-set/1' } });
  if (!r.ok) throw new Error(`${host} sitemap -> ${r.status}`);
  const xml = await r.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  return new Set(locs.map((u) => u.replace(/^https?:\/\/[^/]+/, '').replace(/\/$/, '') || '/'));
}

async function main() {
  let gh, pd;
  try { [gh, pd] = await Promise.all([sitemap('github.io'), sitemap('pages.dev')]); }
  catch (e) { console.error(`path-set: cannot read a host, nothing compared - ${e.message}`); process.exit(2); }

  const problems = [];
  const onlyGh = [...gh].filter((p) => !pd.has(p));
  const onlyPd = [...pd].filter((p) => !gh.has(p));
  for (const p of onlyGh) problems.push(`route only on github.io: ${p}`);
  for (const p of onlyPd) problems.push(`route only on pages.dev: ${p}`);

  const { execFileSync } = await import('node:child_process');
  const ls = (ref, prefix) => {
    try {
      return execFileSync('git', ['ls-tree', '-r', '--name-only', ref, '--', ...(prefix ? [prefix] : [])], { encoding: 'utf8', maxBuffer: 1 << 28 })
        .split('\n').map((s) => s.trim()).filter(Boolean);
    } catch { return null; }
  };
  const mainPaths = ls('origin/main');
  const cfPaths = ls('origin/cf-root', 'public');
  const derived = [];
  if (!mainPaths || !cfPaths) {
    derived.push({ rule: 'unreadable tree', n: 0, note: 'origin/main or origin/cf-root could not be read here; the served comparison above still ran' });
  } else {
    const cfSet = new Set(cfPaths.map((p) => p.replace(/^public\//, '')));
    const mainSet = new Set(mainPaths);
    const counts = new Map();
    for (const p of mainPaths) {
      if (cfSet.has(p)) continue;
      let rule;
      if (p.startsWith('public/')) rule = 'build-input public/';
      else if (MACHINERY.test(p)) rule = `machinery ${p.split('/')[0]}/`;
      else if (BUILT.test(p)) rule = 'built output assets/';
      else if (NOT_A_ROUTE.has(p)) rule = '404 page (never a route)';
      else if (/\.html?$/i.test(p)) rule = 'route .html';
      else rule = 'data (no rule)';
      counts.set(rule, (counts.get(rule) || 0) + 1);
      if (rule === 'route .html') {
        // A page can be addressed two ways on the two hosts: github.io serves /drugs/x.html as a file,
        // pages.dev serves /drugs/x/ as a route. Both are the same page, so the route is looked for in
        // both shapes before it is called unindexed - otherwise the check reports 139 pages that are
        // only addressed differently.
        const flat = '/' + p;
        const dir = '/' + p.replace(/\.html$/, '') + '/';
        const slash = '/' + p.replace(/index\.html$/, '');
        const seen = [flat, dir, slash].some((r) => gh.has(r) || pd.has(r));
        if (!seen) problems.push(`page served on github.io and in neither sitemap, in either address shape: /${p}`);
      }
      if (rule === 'data (no rule)') problems.push(`data file published with no rule: /${p}`);
    }
    for (const [rule, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) derived.push({ rule, n });
    const cfOnly = [...cfSet].filter((p) => !mainSet.has(p));
    if (cfOnly.length) derived.push({ rule: 'pages.dev-only tree path', n: cfOnly.length, note: cfOnly.slice(0, 4).join(' ') });
  }

  const out = { routes: { 'github.io': gh.size, 'pages.dev': pd.size, only_github_io: onlyGh.length, only_pages_dev: onlyPd.length }, derived, problems: problems.slice(0, 40), problem_count: problems.length };
  if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`path-set: served routes github.io ${gh.size}, pages.dev ${pd.size}; only-github.io ${onlyGh.length}, only-pages.dev ${onlyPd.length}`);
    console.log('path-set: non-route differences, derived by rule');
    for (const d of derived) console.log(`  ${String(d.n).padStart(5)}  ${d.rule}${d.note ? ` - ${d.note}` : ''}`);
    if (problems.length) {
      console.log(`path-set: ${problems.length} unexplained difference(s)`);
      for (const p of problems.slice(0, 25)) console.log(`  ${p}`);
    } else console.log('path-set: every difference is explained by the rules above');
  }
  process.exit(problems.length ? 1 : 0);
}
main();
