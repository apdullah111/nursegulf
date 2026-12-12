#!/usr/bin/env node
/* Proves the two content guards can still fail, without a build.

     node scripts/page-text-test.mjs

   The empty-#root guard in scripts/prerender.mjs had stopped being a test of anything: every app
   route carries the founder footer inside #root, so "is there anything in #root" was always yes. A
   guard that cannot fail is worse than no guard, because it is counted as coverage. So the question
   both guards ask now lives in one function, and this exercises it against the shapes that matter,
   including the exact page that made the old one useless: a #root holding nothing but the footer.

   What it holds:
     * a #root holding only the footer is empty, so the guard fires on a route whose block is ''
     * a #root holding only inline scripts is empty: the shell's JSON summary is not page text
     * a #root holding a real block is not empty, so the guard does not fire on every page
     * the floor rejects 148 characters and accepts 149, so it is a floor and not a mood
     * a page with no #root at all is empty rather than passing by accident */
import fs from 'node:fs';
import { rootOwnText, MIN_CONTENT_TEXT } from './page-text.mjs';

/* The founder line is read from the same file the app and the prerender write it from, so this
   test cannot pass on a wording the site no longer uses. */
const FOUNDER = '<footer class="foot"><div class="foot-in"><p class="foot-founder">'
  + JSON.parse(fs.readFileSync('src/site-facts.json', 'utf8')).founder.replace(/&/g, '&amp;')
  + '</p></div></footer>';
const page = (root) => `<html><body><div id="root">${root}</div><script>window.x=1</script></body></html>`;
const fails = [];
const check = (what, cond) => { if (!cond) fails.push(what); };

const block = '<div class="wrap"><h1>Pharmacology</h1><p>12 items in the bank test it.</p></div>';

check('a #root holding only the footer reads as empty', rootOwnText(page(FOUNDER)) === '');
check('a #root holding only inline scripts reads as empty', rootOwnText(page('<script>{"records":5510}</script>')) === '');
check('a real block is not empty', rootOwnText(page(block + FOUNDER)).length > 0);
check('the footer is not counted as the page\'s own text',
  rootOwnText(page(block + FOUNDER)) === rootOwnText(page(block)));
check('a page with no #root is empty', rootOwnText('<html><body>nothing</body></html>') === '');
check('a page with an empty #root is empty', rootOwnText(page('')) === '');
check('148 characters of own text is below the floor',
  rootOwnText(page('<p>' + 'a'.repeat(148) + '</p>')) .length === 148 && 148 < MIN_CONTENT_TEXT);
check('149 characters of own text meets the floor',
  rootOwnText(page('<p>' + 'a'.repeat(149) + '</p>')).length === 149 && 149 >= MIN_CONTENT_TEXT);

if (fails.length) {
  console.error('page-text: ' + fails.length + ' check(s) failed');
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log('page-text: ' + 8 + ' checks pass');
