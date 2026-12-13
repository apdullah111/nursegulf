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

console.log(`credits served: ${real.blocks} block(s), ${real.entries} source(s), ${real.sentences} block(s) with no recorded source, `
  + `most in one block ${biggest.hospital} at ${biggest.entries.length}`);
console.log(`credits served: the check fails on a page missing a source (${teeth.length} failure(s) on broken input), so it is comparing something`);
if (real.failures.length) {
  console.error('FAIL: the served credits page does not match the cards:');
  for (const f of real.failures) console.error(`  ${f}`);
  process.exit(1);
}
