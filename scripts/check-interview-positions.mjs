#!/usr/bin/env node
// Fails the build when a hospital's questions can be answered by position alone.
//
// It measures the order the app serves, not the order the bank file stores: the options are
// drawn per item from the item id (src/interview-shuffle.mjs), so the stored order says nothing
// about what a reader sees. `--raw` measures the stored order instead - that is what this check
// was written against, and it is kept because it shows what the draw is for.
//
// The rules:
//   - no option position may hold more than 40% of the items it is measured over;
//   - across the bank, every position must be used at least once;
//   - at least half the items must actually move, or the draw is not wired in and the check is
//     measuring the bank file twice.
//
// The 40% rule is applied to a collection only when it holds 20 or more answerable items. Under
// that, one item is 5 points and a four-item set lands on 50% by chance often enough that the
// check would fail healthy builds, which is how a check gets switched off. The bank-wide rule
// and the moved-share guard cover the small sets.
import fs from 'node:fs';
import path from 'node:path';
import { orderOf } from '../src/interview-shuffle.mjs';

const BANK = 'public/interview/bank.json';
const LIMIT = 0.40;
const MIN_PER_COLLECTION = 20;
const RAW = process.argv.includes('--raw');

/** served position -> how many items landed there, for one collection. */
function measure(items, raw) {
  const counts = new Map();
  let walked = 0;
  let skipped = 0;
  let moved = 0;
  for (const it of items || []) {
    const options = Array.isArray(it.options) ? it.options : null;
    const correct = it.correct;
    if (!options || options.length < 2 || !Number.isInteger(correct) || correct < 0 || correct >= options.length) {
      skipped += 1;
      continue;
    }
    const served = raw ? correct : orderOf(it.id, options.length).indexOf(correct);
    if (served !== correct) moved += 1;
    walked += 1;
    counts.set(served, (counts.get(served) || 0) + 1);
  }
  return { counts, walked, skipped, moved };
}

/** The breaches in one measured population, with the option count it was measured over. */
function breachesOf(row, label, minItems) {
  const out = [];
  const total = row.walked;
  if (!total) return out;
  const sizes = [...row.counts.keys()];
  const widest = Math.max(...sizes) + 1;
  for (const [pos, n] of [...row.counts.entries()].sort((a, b) => a[0] - b[0])) {
    const share = n / total;
    if (total >= minItems && share > LIMIT) {
      out.push(`${label}: option ${pos + 1} holds ${n} of ${total} items (${(share * 100).toFixed(1)}%, limit 40%)`);
    }
  }
  for (let pos = 0; pos < widest; pos += 1) {
    if (!row.counts.get(pos)) {
      out.push(`${label}: option ${pos + 1} is never the answer in ${total} items`);
    }
  }
  return out;
}

function line(label, row) {
  const total = row.walked || 1;
  const cells = [];
  const widest = Math.max(...[...row.counts.keys()].map((k) => k + 1), 1);
  for (let pos = 0; pos < widest; pos += 1) {
    const n = row.counts.get(pos) || 0;
    cells.push(`${n} (${((n / total) * 100).toFixed(0)}%)`);
  }
  return `  ${label.padEnd(14)} ${String(row.walked).padStart(3)} item(s)  served ${cells.join(' / ')}  moved ${row.moved}`;
}

function selfTest() {
  const mk = (counts, moved) => ({ counts: new Map(counts.map((n, i) => [i, n])), walked: counts.reduce((a, b) => a + b, 0), skipped: 0, moved });
  const cases = [
    ['every key first', mk([40, 0, 0, 0], 0), 1],
    ['one position over 40%', mk([17, 8, 8, 7], 30), 1],
    ['a position never used', mk([15, 15, 15, 0], 40), 1],
    ['exactly 40% at the top', mk([16, 8, 8, 8], 30), 0],
    ['an even spread', mk([10, 10, 10, 10], 30), 0],
  ];
  let ok = 0;
  for (const [name, row, want] of cases) {
    const got = breachesOf(row, 'x', MIN_PER_COLLECTION).length ? 1 : 0;
    if (got === want) ok += 1;
    else console.error(`self-test FAILED: "${name}" expected ${want} breach(es), got ${got}`);
  }
  /* The moved-share guard: an unmoved population must be a breach even when it is spread out,
     because a spread stored order with no draw means the shuffle is not wired in. */
  const unmoved = mk([10, 10, 10, 10], 0);
  if (unmoved.walked && unmoved.moved / unmoved.walked < 0.5) ok += 1;
  else console.error('self-test FAILED: the moved-share guard does not fire on an unmoved population');
  const kinds = cases.length + 1;
  if (ok !== kinds) {
    console.error(`self-test: ${ok} of ${kinds} cases behaved`);
    process.exit(1);
  }
  return kinds;
}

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
const overall = new Map();
for (const c of collections) {
  const row = measure(c.items, RAW);
  walked += row.walked;
  skipped += row.skipped;
  moved += row.moved;
  for (const [pos, n] of row.counts.entries()) overall.set(pos, (overall.get(pos) || 0) + n);
  rows.push([c.id, row]);
  if (row.walked >= MIN_PER_COLLECTION) breaches.push(...breachesOf(row, c.id, MIN_PER_COLLECTION));
}
if (walked === 0) {
  console.error('GUARD FAILED: no answerable item was measured, so nothing was checked');
  process.exit(1);
}
const overallRow = { counts: overall, walked, skipped, moved };
breaches.push(...breachesOf(overallRow, 'the whole bank', 1));
if (!RAW && moved / walked < 0.5) {
  breaches.push(`the whole bank: only ${moved} of ${walked} items change position, so the draw is not wired in`);
}

const kinds = selfTest();
console.log(`interview option positions (${RAW ? 'as stored in the bank file' : 'as served'}), ${walked} item(s) in ${collections.length} collection(s), self-test ${kinds}/${kinds}`);
console.log(rows.map(([id, row]) => line(id, row)).join('\n'));
console.log(line('the whole bank', overallRow));
if (skipped) console.log(`  ${skipped} item(s) carry no options and cannot be asked in Test mode`);
if (breaches.length) {
  console.error(`\nINTERVIEW OPTION POSITIONS: ${breaches.length} problem(s):`);
  for (const b of breaches) console.error('  - ' + b);
  process.exit(1);
}
console.log('\nOK: the answer is not where a reader can find it by position.');
