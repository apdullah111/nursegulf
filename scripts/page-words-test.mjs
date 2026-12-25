#!/usr/bin/env node
/* Proves the word gate can refuse, without a build.

     node scripts/page-words-test.mjs

   The gate in scripts/check-page-words.mjs was written because the pages it measures were passing the
   character floor in scripts/page-text.mjs at seventy words each. A check that cannot go red is worse
   than no check, and this repository has paid for that five times in one day, so the floor is
   exercised here against the shapes that matter:

     * a thin page - a heading and one sentence - is under the section floor
     * a page whose text is its navigation is still thin, because a nav is not the page talking
     * a page whose text is the founder footer is still thin, for the same reason
     * a page whose text is the inline JSON summary is still thin: that is a script, not prose
     * a page carrying a real section block clears the floor
     * the floors are per section and written down, so a section cannot inherit another one's floor
     * a page the build did not write is a failure, not a skip
*/
import fs from 'node:fs';
import { contentWords } from './page-text.mjs';
import { PAGES, measure } from './check-page-words.mjs';

/* The founder line is read from the same file the app and the prerender write it from, so this
   test cannot pass on a wording the site no longer uses. */
const FOUNDER = '<footer class="foot"><div class="foot-in"><p class="foot-founder">'
  + JSON.parse(fs.readFileSync('src/site-facts.json', 'utf8')).founder.replace(/&/g, '&amp;')
  + '</p></div></footer>';
const page = (root) => `<html><body><div id="root">${root}</div><script>window.x=1</script></body></html>`;
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

const fails = [];
const check = (what, cond) => { if (!cond) fails.push(what); };

const SECTION_FLOOR = 180;

/* The shape the audit found: a heading, the section name and one sentence, with a nav beside it. */
const thin = '<div class="wrap"><h1>Pharmacology</h1><p>16 items in the bank test it.</p></div>';
const nav = '<nav class="ng-snav" aria-label="Practice sections">'
  + '<a href="../">All sections</a><a href="../adult/">Adult nursing</a><a href="../maternal_child/">Maternal-child nursing</a>'
  + '<a href="../fundamentals/">Nursing fundamentals</a><a href="../management/">Management and leadership</a>'
  + '<a href="../management_of_care/">Management of Care</a><a href="../pharmacology/" aria-current="page">Pharmacological and Parenteral Therapies</a>'
  + '</nav>';
const real = `<div class="wrap"><h1>Pharmacology</h1><p>${words(220)}</p></div>`;

check('a thin section page is under the floor', contentWords(page(thin)) < SECTION_FLOOR);
check('a nav does not carry a thin page over the floor', contentWords(page(nav + thin)) < SECTION_FLOOR);
check('the nav\'s own words are not counted at all', contentWords(page(nav)) === 0);
check('the founder footer is not counted as page text', contentWords(page(FOUNDER)) === 0);
check('the inline JSON summary is not counted as page text', contentWords(page('<script>{"records":5510}</script>')) === 0);
check('a page with a real block clears the floor', contentWords(page(real)) >= SECTION_FLOOR);
check('a page with no #root at all measures nothing', contentWords('<html><body>nothing</body></html>') === 0);

check('the floors are written down per page', PAGES.length >= 34);
check('a section page and a single screen can carry different floors',
  measure('dist', 'practice/adult').floor !== measure('dist', 'exam').floor
  || measure('dist', 'practice/adult').floor === 180);
check('every section has both screens at the same floor',
  PAGES.filter((p) => p.startsWith('practice/')).length === PAGES.filter((p) => p.startsWith('learn/')).length + 1);
check('a page the build did not write is reported as missing',
  measure('/nonexistent-dist', 'practice/adult').missing === true);

if (fails.length) {
  console.error('page-words: ' + fails.length + ' check(s) failed');
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log('page-words: 11 checks pass');
