#!/usr/bin/env node
/* Proves the reverse-coverage guard can fail, in each of the four ways it exists to catch.

     node scripts/coverage-test.mjs

   scripts/coverage.mjs is the check that matters most in this build: it walks the built tree and asks
   whether every page is either in the sitemap or excluded with a reason, which is the question the
   guard it replaced could not ask (it started from the list, so the 33 pages the list had never heard
   of were invisible to it). A check that strong is worth exactly as much as its ability to fail, and
   it runs only inside a build, so until now nothing exercised it without one.

   What it holds, on a synthetic tree:
     * a correct tree passes
     * a served page in neither list is reported as an orphan
     * a sitemap entry with no page behind it is reported as missing
     * a page both listed and excluded is reported
     * an exclusion for a page the build no longer writes is reported as stale
     * the page walk counts index.html as its directory and top-level .html as itself, and ignores
       feeds, images and other files
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCoverage, servedPages } from './coverage.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-test-'));
const write = (rel, body = '<html></html>') => {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
};

// a tree shaped like the site: a root index, a nested route, a top-level html, and a non-page file
write('index.html');
write('practice/adult/index.html');
write('privacy.html');
write('404.html');
write('jobs/index.json', '{}');

const fails = [];
const check = (what, cond, detail) => { if (!cond) fails.push(what + (detail ? ' - ' + detail : '')); };

const pages = servedPages(root);
check('the walk finds exactly the four pages and nothing else',
  JSON.stringify(pages) === JSON.stringify(['', '404.html', 'practice/adult', 'privacy.html']),
  pages.join(','));
check('the walk does not count a feed as a page', !pages.includes('jobs'), pages.join(','));
check('the walk reports the site root as the empty path', pages.includes(''), pages.join(','));

const listed = ['', 'practice/adult', 'privacy.html'];
const excluded = { '404.html': 'the not-found document, never indexed' };

const good = checkCoverage(root, { listed, excluded });
check('a correct tree passes', good.ok, good.message);

const orphan = checkCoverage(root, { listed: ['', 'practice/adult'], excluded: {} });
check('a served page in neither list is an orphan', !orphan.ok && orphan.orphans.includes('privacy.html'),
  JSON.stringify(orphan.orphans));

const missing = checkCoverage(root, { listed: [...listed, 'diplomas'], excluded });
check('a sitemap entry with no page is missing', !missing.ok && missing.missing.includes('diplomas'),
  JSON.stringify(missing.missing));

const both = checkCoverage(root, { listed, excluded: { ...excluded, 'privacy.html': 'also excluded' } });
check('a page both listed and excluded is reported', !both.ok && both.both.includes('privacy.html'),
  JSON.stringify(both.both));

const stale = checkCoverage(root, { listed, excluded: { ...excluded, 'mistakes': 'a page nobody builds' } });
check('an exclusion for a page the build does not write is stale', !stale.ok && stale.stale.includes('mistakes'),
  JSON.stringify(stale.stale));

check('the failure message names what to do about an orphan',
  orphan.message.includes('scripts/routes.mjs'), orphan.message.slice(0, 80));

fs.rmSync(root, { recursive: true, force: true });

if (fails.length) {
  console.error('coverage-test: ' + fails.length + ' check(s) failed');
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log('coverage-test: 9 checks pass');
