/**
 * The credits page, checked in the file that is served rather than in the source that should
 * produce it.
 *
 * The hospital credits used to exist only after the app mounted, so the served page carried none of
 * them and every earlier count of "151 lines" was a count of what JavaScript would render, not of
 * what a reader without JavaScript, or a crawler, receives. This check reads dist/credits/index.html
 * and compares it with the same computation the app renders: the block count, the entry count, the
 * block that carries the most entries, the blocks with no recorded source and their sentence, and
 * one card named by hand (baheya) whose logo has no recorded source.
 *
 * It is shown failing on a deliberately broken copy of that file before it is trusted.
 */
import fs from 'node:fs';
import { computeLedger, cardCredits } from './credits-ledger.mjs';

const FILE = 'dist/credits/index.html';
const bank = JSON.parse(fs.readFileSync('public/interview/bank.json', 'utf8'));
const rows = JSON.parse(fs.readFileSync('public/credits/assets.json', 'utf8'));
/* The page's hero, read from the one file src/Credits.tsx renders and scripts/prerender.mjs writes into
   the served document. It is the page's largest paint, so it has to be in the document; and because both
   sides read this file, a served hero that does not match it means the page will flash one hero and then
   the other. */
const HERO = JSON.parse(fs.readFileSync('src/credits-hero.json', 'utf8'));
const escHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CARDS = cardCredits(bank, computeLedger(rows, bank, 'public').rows);
const expectedBlocks = CARDS.length;
const expectedEntries = CARDS.reduce((n, c) => n + c.entries.length, 0);
const gaps = CARDS.filter((c) => !c.entries.length);
const biggest = CARDS.slice().sort((a, b) => b.entries.length - a.entries.length)[0];

const count = (html, needle) => (html.split(needle).length - 1);

/** The whole assertion, as a function, so it can be run over broken HTML as well as the real file. */
function judge(html) {
  const failures = [];
  const blocks = count(html, 'data-credit-card=');
  const entries = count(html, 'data-credit-entry');
  if (blocks !== expectedBlocks) failures.push(`the served page carries ${blocks} credit block(s) where ${expectedBlocks} cards show a picture`);
  if (entries !== expectedEntries) failures.push(`the served page carries ${entries} source(s) where the cards record ${expectedEntries}`);
  const sentences = count(html, 'is not recorded on the site');
  if (sentences < gaps.length) failures.push(`the served page carries ${sentences} "not recorded" sentence(s) where ${gaps.length} block(s) have no recorded source`);
  for (const g of gaps) {
    const at = html.indexOf(`data-credit-collection="${g.collection}" data-credit-card="${g.kind}"`)
      >= 0 ? html.indexOf(`data-credit-collection="${g.collection}" data-credit-card="${g.kind}"`) : html.indexOf(`data-credit-collection="${g.collection}"`);
    if (at < 0) { failures.push(`${g.collection}: the block is not on the served page at all`); continue; }
    const seg = html.slice(at, at + 4000);
    if (!seg.includes(g.note)) failures.push(`${g.collection}: the block on the served page does not carry its sentence`);
  }
  /* The block that carries the most entries is the one a single-string design could not hold. */
  const at = html.indexOf(`data-credit-collection="${biggest.collection}"`);
  if (at < 0) failures.push(`${biggest.collection}: the block with the most sources is not on the served page`);
  else {
    const seg = html.slice(at, html.indexOf('</li></ul>', at) + 10);
    const n = count(seg, 'data-credit-entry');
    if (n !== biggest.entries.length) failures.push(`${biggest.collection}: the served block carries ${n} source(s) where the card records ${biggest.entries.length}`);
  }
  /* No image path on the page. The block used to print the file the picture lives in - a leak of the
     site's own layout dressed as a credit, which a reader has no use for and which reads like a
     reference they cannot follow. The hospital section is scanned on its own, because the rest of
     the page legitimately carries asset paths. */
  const start = html.indexOf('data-credit-card=');
  const nextSection = html.indexOf('Practice question source', start);
  const section = start < 0 ? '' : html.slice(start, nextSection > start ? nextSection : start + 400000);
  const paths = [...new Set(section.match(/(?:photos|logos)\/[A-Za-z0-9._-]+\.(?:webp|avif|png|svg|jpe?g)/g) || [])];
  if (paths.length) {
    failures.push(`the hospital credits print ${paths.length} image path(s) where a reader should see a credit: ${paths.slice(0, 3).join(', ')}`);
  }

  /* The hero is in the served document, and its words are the ones src/credits-hero.json holds. A served
     page without it is the page that painted its largest element at 5.4 s because React had to render it. */
  for (const field of ['kicker', 'title', 'lede']) {
    if (!html.includes(escHtml(HERO[field]))) failures.push(`the served page does not carry the hero ${field} from src/credits-hero.json`);
  }

  /* One card named by hand: its logo has no recorded source, so its sentence has to be there. */
  const b = html.indexOf('data-credit-collection="baheya"');
  if (b < 0) failures.push('baheya: no block on the served page');
  else if (!html.slice(b, b + 4000).includes('The source of this logo is not recorded on the site.')) {
    failures.push('baheya: the block on the served page does not say its logo source is unrecorded');
  }
  return { failures, blocks, entries, sentences };
}

if (!fs.existsSync(FILE)) {
  console.error(`FAIL: ${FILE} does not exist - the credits page was not prerendered`);
  process.exit(1);
}
const html = fs.readFileSync(FILE, 'utf8');
const real = judge(html);

/* Teeth: the same assertions over a copy with one source removed, which must fail. */
const broken = html.replace(/<li class="credit-source" data-credit-entry="">[\s\S]*?<\/li>/, '');
if (broken === html) {
  console.error('FAIL: the served credits page carries no source list to break - the check would compare nothing');
  process.exit(1);
}
const teeth = judge(broken).failures;
if (!teeth.length) {
  console.error('FAIL: removing a source from the served page did not fail this check');
  process.exit(1);
}
/* Teeth for the path rule too: the same page with one image path put back into a block must fail. */
const at0 = html.indexOf('data-credit-entry="">');
const leaked = at0 < 0 ? html : html.slice(0, at0 + 20) + 'photos/leaked.webp ' + html.slice(at0 + 20);
const teethPath = leaked === html ? [] : judge(leaked).failures.filter((f) => f.includes('image path(s)'));
if (!teethPath.length) {
  console.error('FAIL: putting an image path back into a credit block did not fail this check');
  process.exit(1);
}

/* Teeth for the hero rule: the same page with the hero title taken out must fail, or this check is not
   comparing the thing it names. */
const noHero = html.replace(/<h1 class="ui-title">[\s\S]*?<\/h1>/, '');
if (noHero === html) {
  /* No hero in the document at all: the substantive failure is the one worth printing, not a complaint
     about the teeth of a rule that had nothing to bite. */
  console.error('FAIL: the served credits page carries no hero (no h1.ui-title), so the largest paint cannot land with the first paint:');
  for (const f of real.failures) console.error(`  ${f}`);
  process.exit(1);
}
const teethHero = judge(noHero).failures.filter((f) => f.includes('src/credits-hero.json'));
if (!teethHero.length) {
  console.error('FAIL: taking the hero out of the served page did not fail this check');
  process.exit(1);
}

console.log(`credits served: ${real.blocks} block(s), ${real.entries} source(s), ${real.sentences} block(s) with no recorded source, `
  + `most in one block ${biggest.hospital} at ${biggest.entries.length}`);
console.log(`credits served: the hero (${HERO.title}) is in the served document and matches src/credits-hero.json; the check fails when it is taken out (${teethHero.length} failure(s) on that input)`);
console.log(`credits served: the check fails on a page missing a source (${teeth.length} failure(s) on broken input) and on an image path put back into a block (${teethPath.length}), so it is comparing something`);
if (real.failures.length) {
  console.error('FAIL: the served credits page does not match the cards:');
  for (const f of real.failures) console.error(`  ${f}`);
  process.exit(1);
}
