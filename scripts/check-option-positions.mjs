#!/usr/bin/env node
// Fails the build when a question format's answer can be found by position alone.
//
// Two different rules, because the formats differ:
//
//   multi-select (more than one correct index)  The giveaway is the correct set being the
//     first k options in order. That should happen by chance about 1/C(n,k) of the time, so
//     anything above a quarter of a format's items means the options were never shuffled.
//
//   single-answer  Position 0 is the target, not a fault: a shuffled four-option item puts
//     its key first a quarter of the time. So the threshold is the chance rate for that
//     format's own option count plus five points, not a flat quarter. A flat quarter would
//     fail a healthy four-option format every build, which is how a check gets switched off.
//
// A shuffle that ran is not a shuffle that worked. An id-seeded draw is uniform on average but
// not per format: 32 cloze items that had already been shuffled still put 31 of 62 keys first,
// which is why this check fails the build rather than printing a report someone has to notice.
//
// The counter this replaces only looked at single-answer items, so all 57 highlights and all
// 15 bowties were invisible to it: the report was green because it could not see the format.
// The first version of this script then read camelCase fields against snake_case bank files,
// walked zero items and printed OK. Three guards now stand against that:
//
//   1. the population walked must equal the item count public/bank/index.json declares;
//   2. every format index.json counts must appear here with that same count, so a format
//      cannot drop out of view and leave the rest green;
//   3. the self-test plants unshuffled copies of real bank items (real field names, real
//      option shapes) and requires both rules to fire, plus healthy controls that must not.
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const DIR = BANK_INPUT;
const INDEX = path.join(BANK_SERVED, 'index.json');

function loadBank(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
  const items = [];
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const it of data.items || []) items.push(it);
  }
  return { files, items };
}

function typeOf(it) {
  return it.itemType || it.item_type || 'mcq';
}

function correctOf(it) {
  const ci = it.correctIndices ?? it.correct_indices ?? [];
  const one = Number.isInteger(it.correctIndex) ? it.correctIndex
    : (Number.isInteger(it.correct_index) ? it.correct_index : null);
  return [...new Set([...ci, ...(one === null ? [] : [one])])].sort((a, b) => a - b);
}

function classify(items) {
  const byType = new Map();
  let walked = 0;
  for (const it of items) {
    const t = typeOf(it);
    const opts = it.options || [];
    const correct = correctOf(it);
    if (!correct.length || opts.length < 2) continue;
    if (!byType.has(t)) byType.set(t, { n: 0, multi: 0, firstK: 0, single: 0, atZero: 0, chanceSum: 0 });
    const row = byType.get(t);
    walked += 1;
    row.n += 1;
    if (correct.length > 1) {
      row.multi += 1;
      if (correct.every((v, i) => v === i)) row.firstK += 1;
    } else {
      row.single += 1;
      row.chanceSum += 1 / opts.length;
      if (correct[0] === 0) row.atZero += 1;
    }
  }
  return { byType, walked };
}

function breachesOf(byType) {
  const breaches = [];
  const lines = [];
  for (const t of [...byType.keys()].sort()) {
    const r = byType.get(t);
    if (r.multi) {
      const share = r.firstK / r.multi;
      const bad = share > 0.25;
      lines.push(`${t.padEnd(10)} multi-select  first-k key ${r.firstK}/${r.multi} (${(share * 100).toFixed(1)}%, limit 25%)${bad ? '  FAIL' : ''}`);
      if (bad) breaches.push(`${t}: ${r.firstK} of ${r.multi} multi-select items key the first k options`);
    }
    if (r.single) {
      const chance = r.chanceSum / r.single;
      const limit = chance + 0.05;
      const share = r.atZero / r.single;
      const bad = share > limit;
      lines.push(`${t.padEnd(10)} single-answer position 1 ${r.atZero}/${r.single} (${(share * 100).toFixed(1)}%, limit ${(limit * 100).toFixed(1)}%)${bad ? '  FAIL' : ''}`);
      if (bad) breaches.push(`${t}: ${r.atZero} of ${r.single} single-answer items put the key first, above the ${(limit * 100).toFixed(1)}% chance rate`);
    }
  }
  return { lines, breaches };
}

// Clone a real bank item with a forced key, so the self-test runs on the shapes the bank
// actually ships rather than on objects written to match this script's own field names.
function planted(real, type, correct) {
  const it = JSON.parse(JSON.stringify(real));
  it.item_type = type;
  delete it.itemType;
  if (correct.length > 1) {
    it.correct_indices = correct;
    delete it.correct_index;
    delete it.correctIndex;
    delete it.correctIndices;
  } else {
    it.correct_index = correct[0];
    delete it.correct_indices;
    delete it.correctIndex;
    delete it.correctIndices;
  }
  return it;
}

function selfTest(items) {
  const single = items.find((it) => correctOf(it).length === 1 && (it.options || []).length === 4);
  const multi = items.find((it) => correctOf(it).length === 3 && (it.options || []).length >= 6);
  if (!single || !multi) {
    console.error('self-test failed: the bank no longer holds a real single-answer four-option item and a real six-option three-key item to plant');
    process.exit(1);
  }
  const n = 40;
  const badSingle = Array.from({ length: n }, () => planted(single, 'selftest-single', [0]));
  const badMulti = Array.from({ length: n }, () => planted(multi, 'selftest-multi', [0, 1, 2]));
  const okSingle = Array.from({ length: n }, () => planted(single, 'selftest-single-ok', [3]));
  const okMulti = Array.from({ length: n }, () => planted(multi, 'selftest-multi-ok', [0, 2, 4]));
  const cases = [
    ['unshuffled single-answer', badSingle, 1],
    ['unshuffled multi-select', badMulti, 1],
    ['shuffled single-answer', okSingle, 0],
    ['shuffled multi-select', okMulti, 0],
  ];
  const failed = [];
  for (const [name, population, want] of cases) {
    const { byType } = classify(population);
    const got = breachesOf(byType).breaches.length;
    if (got !== want) failed.push(`${name}: expected ${want} breach(es), got ${got}`);
  }
  if (failed.length) {
    console.error('self-test failed:');
    for (const f of failed) console.error('  - ' + f);
    process.exit(1);
  }
  return cases.length;
}

const { files, items } = loadBank(DIR);
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const declared = index?.summary?.items;
if (!Number.isInteger(declared)) {
  console.error('GUARD FAILED: public/bank/index.json carries no summary.items count to check against');
  process.exit(1);
}
if (items.length !== declared) {
  console.error(`GUARD FAILED: walked ${items.length} items from ${files.length} files, but index.json declares ${declared}. A check that reads the wrong field names sees nothing and passes.`);
  process.exit(1);
}

const { byType, walked } = classify(items);
if (walked !== declared) {
  console.error(`GUARD FAILED: ${declared} items in the bank but only ${walked} carry a usable key and options`);
  process.exit(1);
}
const declaredTypes = {};
for (const track of Object.values(index.types || {})) {
  for (const [t, c] of Object.entries(track || {})) declaredTypes[t] = (declaredTypes[t] || 0) + c;
}
const typeGaps = [];
for (const [t, c] of Object.entries(declaredTypes)) {
  const seen = byType.get(t)?.n ?? 0;
  if (seen !== c) typeGaps.push(`${t}: index.json counts ${c}, this check walked ${seen}`);
}
if (typeGaps.length) {
  console.error('GUARD FAILED: a format is missing from this check, so its share would pass unmeasured:');
  for (const g of typeGaps) console.error('  - ' + g);
  process.exit(1);
}

const tested = selfTest(items);
const { lines, breaches } = breachesOf(byType);

console.log(`option positions: ${walked} items in ${files.length} files, ${byType.size} formats, self-test ${tested}/${tested}`);
console.log(lines.join('\n'));
if (breaches.length) {
  console.error('\nOPTION POSITIONS: ' + breaches.length + ' format(s) can be answered by position alone:');
  for (const b of breaches) console.error('  - ' + b);
  process.exit(1);
}
console.log('\nOK: no format keys its answer to the first options more often than chance allows.');
