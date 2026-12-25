/**
 * Reverse coverage: every page in the build is either in the sitemap or excluded on the record,
 * with a reason.
 *
 * Why this exists. Before patches 4 and 5, 33 of the 48 served pages were absent from a 15-URL
 * sitemap and nothing failed. The guard in scripts/prerender.mjs checked the list against the build
 * (routes.mjs versus PRERENDER_ROUTES) and the text inside a listed page, and both of those passed:
 * the 33 were pages the list had never heard of, so no check that starts from the list could see
 * them. A guard that only looks one way cannot find the pages it was not told about.
 *
 * So this walks the built tree instead and asks the opposite question. A page that is neither listed
 * nor excluded stops the build. Exclusions are not a silencer: each one carries the reason it is not
 * in the sitemap, and an exclusion whose page no longer exists fails too, so the map cannot rot into
 * a list of reasons for pages nobody serves any more.
 */

import fs from 'fs';
import path from 'path';

/**
 * Every page file in a built tree: each index.html as its directory path ('' for the site root),
 * each top-level .html as its filename. Feeds, images, fonts and models are not pages.
 */
export function servedPages(distDir) {
  const out = [];
  const walk = (dir, rel) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(abs, r);
      else if (ent.name === 'index.html') out.push(rel);
      /* A nested .html file is a page too: the drug library writes drugs/<slug>.html, and before
         this every one of those pages was invisible to this walk, so the sitemap could list them
         and coverage would still report them as pages the build never wrote. */
      else if (ent.name.endsWith('.html')) out.push(r);
    }
  };
  walk(distDir, '');
  return out.sort();
}

/**
 * @param distDir  the built site
 * @param listed   paths the sitemap will contain ('' is the site root)
 * @param excluded path -> the reason it is deliberately not in the sitemap
 */
export function checkCoverage(distDir, { listed, excluded }) {
  const served = servedPages(distDir);
  const has = new Set(served);
  const listedSet = new Set(listed);
  const ex = excluded || {};
  const orphans = served.filter((p) => !listedSet.has(p) && !ex[p]);
  const both = served.filter((p) => listedSet.has(p) && ex[p]);
  const stale = Object.keys(ex).filter((p) => !has.has(p));
  const missing = listed.filter((p) => !has.has(p));
  const problems = [];
  if (orphans.length) {
    problems.push(
      `${orphans.length} served page(s) are in neither the sitemap nor EXCLUDED_FROM_SITEMAP:\n` +
      orphans.map((p) => `    /${p ? p + '/' : ''}`).join('\n') +
      `\n  Add each one to scripts/routes.mjs - to a sitemap list if it should be indexed, or to\n` +
      `  EXCLUDED_FROM_SITEMAP with the reason it should not.`,
    );
  }
  if (missing.length) {
    problems.push(
      `${missing.length} sitemap entr(y/ies) point at a page the build did not write:\n` +
      missing.map((p) => `    /${p ? p + '/' : ''}`).join('\n'),
    );
  }
  if (both.length) {
    problems.push(
      `${both.length} page(s) are both listed in the sitemap and excluded from it:\n` +
      both.map((p) => `    /${p ? p + '/' : ''}`).join('\n'),
    );
  }
  if (stale.length) {
    problems.push(
      `${stale.length} exclusion(s) name a page the build does not serve, so the reason is stale:\n` +
      stale.map((p) => `    ${p} (${ex[p]})`).join('\n'),
    );
  }
  return {
    ok: problems.length === 0,
    served: served.length,
    listed: listed.length,
    excluded: Object.keys(ex).length,
    orphans,
    missing,
    both,
    stale,
    message: problems.length ? `prerender: FAILED - sitemap coverage\n  ${problems.join('\n  ')}` : '',
  };
}
