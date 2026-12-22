#!/usr/bin/env node
/* Every item must carry a key in the shape its own item type uses, so an ungradeable item cannot ship.
   The failure this prevents: an item with no key is served, the key fetch answers found:false, the client
   grades against an empty set, and a candidate who answers correctly is marked wrong with no warning.
   Shapes: single answer, sata, highlight, cloze and case_study use correct_index / correct_indices;
   matrix needs a numeric correct on every row; bowtie needs a non-empty correct_indices on every row.
   A gate that understood only single-answer items would pass exactly the items most likely to slip.
   usage: check-keys-present.mjs [dir] [--selftest] */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const dir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : BANK_INPUT;
const ROW_KEYED = new Set(['matrix', 'bowtie']);

export function problemsOf(items, file = '') {
  const out = [];
  for (const it of items) {
    const id = it.id || '(no id)';
    const where = file ? `${file} ` : '';
    const type = String(it.item_type || '');
    const opts = Array.isArray(it.options) ? it.options : [];
    const itn = it.interaction && typeof it.interaction === 'object' ? it.interaction : {};
    if (ROW_KEYED.has(type)) {
      const rows = Array.isArray(itn.rows) ? itn.rows : [];
      if (!rows.length) { out.push(`${where}${id}: ${type} item has no interaction.rows`); continue; }
      rows.forEach((r, i) => {
        if (type === 'matrix') {
          if (!Number.isFinite(Number(r && r.correct))) out.push(`${where}${id}: matrix row ${i} carries no numeric correct column`);
        } else {
          const ci = Array.isArray(r && r.correct_indices) ? r.correct_indices : [];
          if (!ci.length) out.push(`${where}${id}: bowtie row ${i} carries no correct_indices`);
        }
      });
      continue;
    }
    const cis = Array.isArray(it.correct_indices) ? it.correct_indices.filter((n) => Number.isInteger(n)) : [];
    const ci = it.correct_index;
    const indexOk = Number.isInteger(ci) && ci >= 0 && (opts.length === 0 || ci < opts.length);
    const setOk = cis.length > 0 && (opts.length === 0 || cis.every((n) => n >= 0 && n < opts.length));
    /* BOTH FIELDS, AND THEY MUST AGREE. Until 22 December this gate accepted either field, and 48 MCQ
       items carried correct_index with no correct_indices at all. They were graded correctly, but only
       because two pieces of code repaired the gap on the way to the reader: normalizeItem unshifts
       correct_index into correctIndices, and applyKey overwrites both from the database key. Nothing in
       the data would have refused the next one, and a refactor of either repair would have turned an
       absent field into an ungradeable item. The shape is now held where it belongs - an item that names
       its key in one field and not the other is not shipped, and neither is one whose two fields name
       different options. */
    if (!indexOk) out.push(`${where}${id}: ${type || 'item'} carries no usable correct_index`);
    else if (!setOk) out.push(`${where}${id}: ${type || 'item'} carries no usable correct_indices`);
    else if (!cis.includes(ci)) out.push(`${where}${id}: ${type || 'item'} names different keys - correct_index ${ci} is not in correct_indices [${cis.join(',')}]`);
    else if (type === 'mcq' && (cis.length !== 1 || cis[0] !== ci)) out.push(`${where}${id}: mcq names more than one key - correct_indices [${cis.join(',')}] against correct_index ${ci}`);
  }
  return out;
}

if (process.argv.includes('--selftest')) {
  /* The first good case is the shape every item must now have: both fields, naming the same option.
     The bad cases include the three the old gate passed - one field only, an mcq whose array names a
     second option, and an mcq whose array omits its own index - because a self-test that only feeds
     the gate what it already refused proves nothing about the rule that changed. */
  const good = [
    { id: 'a', item_type: 'mcq', options: ['x', 'y'], correct_index: 1, correct_indices: [1] },
    { id: 'a2', item_type: 'sata', options: ['x', 'y', 'z'], correct_index: 0, correct_indices: [0, 2] },
  ];
  const bad = [
    { id: 'b', item_type: 'mcq', options: ['x', 'y'] },
    { id: 'b2', item_type: 'mcq', options: ['x', 'y'], correct_index: 1 },
    { id: 'b3', item_type: 'mcq', options: ['x', 'y'], correct_indices: [1] },
    { id: 'b4', item_type: 'mcq', options: ['x', 'y'], correct_index: 1, correct_indices: [0] },
    { id: 'b5', item_type: 'mcq', options: ['x', 'y'], correct_index: 1, correct_indices: [1, 0] },
    { id: 'c', item_type: 'sata', options: ['x', 'y'], correct_index: 0, correct_indices: [] },
    { id: 'd', item_type: 'matrix', interaction: { rows: [{ text: 'x' }] } },
    { id: 'e', item_type: 'bowtie', interaction: { rows: [{ bucket: 'a' }] } },
    { id: 'f', item_type: 'mcq', options: ['x', 'y'], correct_index: 9, correct_indices: [9] },
  ];
  const ok = problemsOf(good).length === 0 && problemsOf(bad).length === bad.length;
  console.log(ok ? `check-keys-present: self-test passes, ${bad.length} broken shapes all caught` : `check-keys-present: SELF-TEST FAILED - ${JSON.stringify(problemsOf(bad))}`);
  process.exit(ok ? 0 : 1);
}

const index = JSON.parse(fs.readFileSync(path.join(BANK_SERVED, 'index.json'), 'utf8'));
const files = batchNames(dir);
let total = 0;
const problems = [];
for (const f of files) {
  const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const items = Array.isArray(doc) ? doc : doc.items || [];
  total += items.length;
  problems.push(...problemsOf(items, f));
}
if (problems.length) {
  console.error(`check-keys-present: ${problems.length} item(s) carry no usable key`);
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log(`check-keys-present: ok, all ${total} items carry a key in their own shape`);
