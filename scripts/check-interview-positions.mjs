#!/usr/bin/env node
// Fails the build when a hospital's questions can be answered by position alone.
//
// It measures the order the app serves, not the order the bank file stores: the options are drawn
// per item from the item id (src/interview-shuffle.mjs), so the stored order says nothing about
// what a reader sees. `--raw` measures the stored order instead - that is what this check was
// written against, and it is kept because it shows what the draw is for.
//
// The rules:
//   - no option position may hold more than 40% of the items it is measured over;
//   - every position up to the widest option count in the collection must be used at least once;
//   - at least half the items must actually move;
//   - src/interview.ts must call the draw, or the served order is the bank's order;
//   - the served options must be the same set as the bank's, with the key on the option the bank
//     keyed.
//
// The last two exist because a check that only ever reads the draw cannot tell whether the draw is
// wired in, and because a text comparison alone passes a dropped or duplicated option.
//
// The 40% rule applies to a collection only when it holds 20 or more answerable items. Under that,
// one item is 5 points and a four-item set lands on 50% by chance often enough that the check
// would fail healthy builds. The unused-position rule has no such floor: a position nobody serves
// is wrong at any size.
import fs from 'node:fs';
import path from 'node:path';
import { shuffleCollection } from '../src/interview-shuffle.mjs';

const BANK = 'public/interview/bank.json';
const APP = 'src/interview.ts';
const LIMIT = 0.40;
const MIN_PER_COLLECTION = 20;
const RAW = process.argv.includes('--raw');
/* Demonstration hooks, so each guard can be seen failing for its own reason rather than by luck:
   --plant-key runs the real check against a draw that moves the options and leaves the index,
   --plant-short against a draw that never serves the last position. */
const PLANT_KEY = process.argv.includes('--plant-key');
const PLANT_SHORT = process.argv.includes('--plant-short');

/** The moved-share rule, as a function so the self-test can run the gate itself rather than
 *  assert the arithmetic of a number it built by hand. Strictly below a half, so exactly half
 *  passes. */
function movedBreach(moved, walked) {
  return walked > 0 && moved / walked < 0.5
    ? `the whole bank: only ${moved} of ${walked} items change position, so the draw is not moving anything`
    : null;
}

const realDraw = (items) => shuffleCollection(items);
const unremapped = (items) => items.map((it) => (Array.isArray(it.options) && it.options.length > 1
  ? { ...it, options: [it.options[it.options.length - 1], ...it.options.slice(0, -1)] }
  : it));
const oneShort = (items) => items.map((it) => {
  if (!it || !Array.isArray(it.options) || it.options.length < 2) return it;
  const m = it.options.length;
  if (it.correct !== m - 1) return it;
  const options = it.options.slice();
  options[m - 1] = it.options[m - 2];
  options[m - 2] = it.options[m - 1];
  return { ...it, options, correct: m - 2 };
});
const draw = PLANT_KEY ? unremapped : PLANT_SHORT ? oneShort : realDraw;

/** Served position -> how many items landed there, for one collection. `widest` is the largest
 *  option count actually measured, carried out so the caller can require every position below it
 *  to be used instead of taking the range from the positions it happened to see. */
function measure(items, serve) {
  const counts = new Map();
  const list = items || [];
  const served = serve ? serve(list) : list;
  let walked = 0;
  let skipped = 0;
  let moved = 0;
  let widest = 0;
  for (let at = 0; at < list.length; at += 1) {
    const it = list[at] || {};
    const options = Array.isArray(it.options) ? it.options : null;
    const correct = it.correct;
    if (!options || options.length < 2 || !Number.isInteger(correct) || correct < 0 || correct >= options.length) {
      skipped += 1;
      continue;
    }
    const got = served[at] || it;
    if (options.length > widest) widest = options.length;
    if (got.correct !== correct) moved += 1;
    walked += 1;
    counts.set(got.correct, (counts.get(got.correct) || 0) + 1);
  }
  return { counts, walked, skipped, moved, widest };
}

/** The breaches in one measured population. */
function breachesOf(row, label, minItems) {
  const out = [];
  const total = row.walked;
  if (!total) return out;
  for (const [pos, n] of [...row.counts.entries()].sort((a, b) => a[0] - b[0])) {
    const share = n / total;
    if (total >= minItems && share > LIMIT) {
      out.push(`${label}: option ${pos + 1} holds ${n} of ${total} items (${(share * 100).toFixed(1)}%, limit 40%)`);
    }
  }
  for (let pos = 0; pos < row.widest; pos += 1) {
    if (!row.counts.get(pos)) out.push(`${label}: option ${pos + 1} is never the answer in ${total} items`);
  }
  return out;
}

/** The served options must be the same set as the bank's, with the key on the option the bank
 *  keyed. Nothing in the bank stores the key as text, so a draw that forgot to move the index
 *  would leave the page marking a different option correct and no count would notice. */
function optionProblems(collections, serve) {
  const out = [];
  for (const c of collections) {
    const list = c.items || [];
    const served = serve(list);
    for (let at = 0; at < list.length; at += 1) {
      const it = list[at] || {};
      if (!Array.isArray(it.options) || !Number.isInteger(it.correct)) continue;
      const got = served[at] || it;
      const gotOptions = Array.isArray(got.options) ? got.options : [];
      if (gotOptions.length !== it.options.length || [...gotOptions].sort().join('\u0000') !== [...it.options].sort().join('\u0000')) {
        out.push(`${c.id}/${it.id}: the served options are not the bank's set (${gotOptions.length} served, ${it.options.length} in the bank)`);
        continue;
      }
      if (gotOptions[got.correct] !== it.options[it.correct]) {
        out.push(`${c.id}/${it.id}: the served key reads "${gotOptions[got.correct]}" but the bank keyed "${it.options[it.correct]}"`);
      }
    }
  }
  return out;
}

/** The app has to call the draw. Reading only the draw cannot tell whether the page uses it. */
function wiringProblems(src) {
  const out = [];
  if (!/from\s+'\.\/interview-shuffle\.mjs'/.test(src)) {
    out.push(`${APP}: does not import the draw from ./interview-shuffle.mjs`);
    return out;
  }
  const at = src.indexOf('export const itemsOf');
  if (at < 0) {
    out.push(`${APP}: has no itemsOf to check`);
    return out;
  }
  /* Slice to the next top-level export rather than to the first semicolon, so a block body is
     read whole and a correct call written that way is not reported red. */
  const rest = src.slice(at + 'export const itemsOf'.length);
  const cut = rest.indexOf('export ');
  const body = cut < 0 ? rest : rest.slice(0, cut);
  /* The draw has to be mapped over the items, or handed the collection. A bare per-item call on
     the whole array - shuffleItem(c.items) - returns the array untouched, and that must not pass
     for wired. */
  if (!/\.map\(\s*shuffle(Collection|Item)\s*\)|shuffleCollection\s*\(/.test(body)) {
    out.push(`${APP}: itemsOf does not map the draw over the items, so the served order is the bank file's order`);
  }
  return out;
}

function line(label, row) {
  const total = row.walked || 1;
  const cells = [];
  for (let pos = 0; pos < row.widest; pos += 1) {
    const n = row.counts.get(pos) || 0;
    cells.push(`${n} (${((n / total) * 100).toFixed(0)}%)`);
  }
  return `  ${label.padEnd(14)} ${String(row.walked).padStart(3)} item(s)  served ${cells.join(' / ')}  moved ${row.moved}`;
}

function selfTest() {
  let ok = 0;
  let total = 0;
  const check = (name, pass, detail) => {
    total += 1;
    if (pass) { ok += 1; if (detail) console.log(`self-test: ${name} - ${detail}`); }
    else console.error(`self-test FAILED: ${name}${detail ? ' - ' + detail : ''}`);
  };

  /* The fixture: 40 four-option items served 14/13/13, so the answer is never in the last
     option. Forty is above the 20-item floor, so the per-collection rule is active. The fixture
     carries its own draw rather than going through the module's: it has to test the rules, and
     the module's draw is a thing the rules are supposed to be able to fail. Ids are prefixed so
     they cannot collide with the bank's. */
  const servedAt = (items, pick) => items.map((it, i) => {
    const m = it.options.length;
    const target = pick(i, m);
    const options = it.options.slice();
    const keyAt = it.correct;
    options[keyAt] = it.options[target];
    options[target] = it.options[keyAt];
    return { ...it, options, correct: target };
  });
  const fixture = Array.from({ length: 40 }, (_, i) => ({
    id: `selftest-${i}`,
    options: ['opt-1', 'opt-2', 'opt-3', 'opt-4'],
    correct: 0,
  }));
  const shortDraw = (items) => servedAt(items, (i) => i % 3);
  const evenDraw = (items) => servedAt(items, (i) => i % 4);
  const shortRow = measure(fixture, shortDraw);
  check('measure walks the whole fixture', shortRow.walked === 40, `walked ${shortRow.walked} of 40`);
  check('the fixture serves no key in option 4', !shortRow.counts.has(3), `positions ${JSON.stringify([...shortRow.counts.entries()])}`);
  check('the fixture spreads 14/13/13', shortRow.counts.get(0) === 14 && shortRow.counts.get(1) === 13 && shortRow.counts.get(2) === 13,
    `served ${shortRow.counts.get(0)}/${shortRow.counts.get(1)}/${shortRow.counts.get(2)}`);
  const shortBreaches = breachesOf(shortRow, 'fixture', MIN_PER_COLLECTION);
  check('one breach, and it names option 4', shortBreaches.length === 1 && /fixture: option 4 is never the answer in 40 items/.test(shortBreaches[0]),
    shortBreaches.join(' | ') || 'no breach');
  const cells = line('fixture', shortRow).split('served ')[1].split('  moved')[0].split(' / ');
  check('the report prints four cells, not three', cells.length === 4, line('fixture', shortRow).trim());
  /* The control: the same 40 items and ids, only the key position changed to i % 4, so each
     position holds 10 and nothing should be reported. */
  const evenRow = measure(fixture, evenDraw);
  check('the control serves 10 in each position with no breach', breachesOf(evenRow, 'fixture', MIN_PER_COLLECTION).length === 0,
    `positions ${JSON.stringify([...evenRow.counts.entries()])}`);

  /* The moved-share gate, run rather than described. */
  check('the moved-share gate fires at 0 of 40', movedBreach(0, 40) !== null, String(movedBreach(0, 40)));
  check('the moved-share gate does not fire at 165 of 242', movedBreach(165, 242) === null);
  check('the moved-share gate does not fire at exactly 121 of 242', movedBreach(121, 242) === null);
  check('the moved-share gate fires at 120 of 242', movedBreach(120, 242) !== null, String(movedBreach(120, 242)));

  /* The key and set guards, and their control. */
  const planted = { id: 'x', items: [{ id: 'planted', options: ['a', 'b', 'c', 'd'], correct: 1 }] };
  const rotated = (list) => list.map((it) => ({ ...it, options: [it.options[1], it.options[0], it.options[2], it.options[3]] }));
  const dropped = (list) => list.map((it) => ({ ...it, options: it.options.slice(0, 3) }));
  const caught = optionProblems([planted], rotated);
  check('the key guard catches options moved with the index left behind', caught.length === 1 && /served key reads "a" but the bank keyed "b"/.test(caught[0]), caught.join(' | '));
  const lost = optionProblems([planted], dropped);
  check('the set guard catches a dropped option', lost.length === 1 && /not the bank's set/.test(lost[0]), lost.join(' | '));
  check('the option guards stay quiet on an item that was not moved', optionProblems([planted], (list) => list).length === 0);

  /* The wiring guard, its two rejections and its two acceptances. */
  const w = (body) => wiringProblems(`import { shuffleItem } from './interview-shuffle.mjs';\n${body}`);
  check('the wiring guard rejects an app that imports the draw and does not call it',
    w('export const itemsOf = (c) => c.items;').length === 1, w('export const itemsOf = (c) => c.items;').join(' | '));
  check('the wiring guard rejects a per-item call on the whole array, which returns it untouched',
    w('export const itemsOf = (c) => shuffleItem(c.items);').length === 1, w('export const itemsOf = (c) => shuffleItem(c.items);').join(' | '));
  check('the wiring guard accepts the draw mapped over the items',
    w('export const itemsOf = (c) => c.items.map(shuffleItem);').length === 0);
  check('the wiring guard accepts the collection handed to the draw in a block body',
    w('export const itemsOf = (c) => { const list = c.items; return shuffleCollection(list); };').length === 0);
  /* The raw path: no serve function means the stored order, which is the bank file's. */
  check('measure with no serve function reports the stored order', measure(fixture, null).counts.get(0) === 40,
    `position 1 holds ${measure(fixture, null).counts.get(0)} of 40`);

  if (ok !== total) {
    console.error(`self-test: ${ok} of ${total} cases behaved`);
    process.exit(1);
  }
  return total;
}

/* The self-test runs before the bank is read: an empty or unparseable bank exits 1, and that must
   not be able to hide a broken test. */
const kinds = selfTest();

const bank = JSON.parse(fs.readFileSync(path.resolve(BANK), 'utf8'));
const collections = Array.isArray(bank.collections) ? bank.collections : [];
if (!collections.length) {
  console.error(`GUARD FAILED: ${BANK} carries no collections`);
  process.exit(1);
}

const rows = [];
const breaches = [];
let walked = 0;
let skipped = 0;
let moved = 0;
let widest = 0;
const overall = new Map();
for (const c of collections) {
  const row = measure(c.items, RAW ? null : draw);
  walked += row.walked;
  skipped += row.skipped;
  moved += row.moved;
  if (row.widest > widest) widest = row.widest;
  for (const [pos, n] of row.counts.entries()) overall.set(pos, (overall.get(pos) || 0) + n);
  rows.push([c.id, row]);
  if ((c.items || []).length && row.walked === 0) {
    breaches.push(`${c.id}: ${(c.items || []).length} item(s) and not one of them carries a usable key, so nothing in this collection was judged`);
  }
  if (row.walked >= MIN_PER_COLLECTION) breaches.push(...breachesOf(row, c.id, MIN_PER_COLLECTION));
}
if (walked === 0) {
  console.error('GUARD FAILED: no answerable item was measured, so nothing was checked');
  process.exit(1);
}
const overallRow = { counts: overall, walked, skipped, moved, widest };
breaches.push(...breachesOf(overallRow, 'the whole bank', 1));
if (!RAW) {
  const slow = movedBreach(moved, walked);
  if (slow) breaches.push(slow);
  breaches.push(...wiringProblems(fs.readFileSync(path.resolve(APP), 'utf8')));
  const opts = optionProblems(collections, draw);
  if (!PLANT_KEY) console.log(`key check: ${walked} item(s), the served options are the bank's set and the key reads the option the bank keyed in every one`);
  breaches.push(...opts);
}

console.log(`interview option positions (${RAW ? 'as stored in the bank file' : 'as served'}), ${walked} item(s) in ${collections.length} collection(s), self-test ${kinds}/${kinds}`);
console.log(rows.map(([id, row]) => line(id, row)).join('\n'));
console.log(line('the whole bank', overallRow));
if (skipped) console.log(`  ${skipped} item(s) carry no usable options and cannot be asked in Test mode`);
if (breaches.length) {
  console.error(`\nINTERVIEW OPTION POSITIONS: ${breaches.length} problem(s):`);
  for (const b of breaches) console.error('  - ' + b);
  process.exit(1);
}
console.log('\nOK: the answer is not where a reader can find it by position, and the key still points at its own option.');
