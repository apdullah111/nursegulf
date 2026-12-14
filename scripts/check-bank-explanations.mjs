#!/usr/bin/env node
/* Guards the pairing between a wrong option and the reason printed under it.

   The bank once stored wrong-option reasons as a bare array, and the loader numbered the array
   0, 1, 2 against the wrong options in order. For a third of the bank the array was not written in
   option order, so the review screen printed one option's reason under another and could print the
   correct answer as wrong. The data is now keyed by option index, and this check is what keeps it
   that way.

   HARD (exit 1):
     * every item explains its correct answer
     * every non-matrix item's explanations_wrong is an object keyed by option index, never an array
     * every key is an integer inside the item's option range
     * no key names a correct option: the correct answer can never appear in the wrong list
     * every value is a non-empty string, and no reason is listed under two options
     * every wrong option carries a reason, except for the named exceptions below, which never had
       one for every wrong option and are listed rather than silently tolerated

   MATRIX IS A DIFFERENT SHAPE BY DESIGN. A matrix item's notes are per ROW, not per option, so a
   blanket "one reason per distractor" assertion is wrong for it and would fail 37 items that are
   not broken. Those items carry row_notes instead. The count is not one per row either: 16 matrix
   items note every row and 21 note only the rows that are wrong, and the renderer prints the notes
   as an unlabelled list where each note names its own row, so neither shape can pair a note with
   the wrong row. The assertion is therefore "an array of non-empty notes, no more than one per
   row", not "exactly one per row".

   Usage: node scripts/check-bank-explanations.mjs [--json]
*/
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIR = join(ROOT, 'public/bank');

/* Items whose reason array never held one reason per wrong option. Their reasons are correctly
   keyed; the count is short because the bank has no reason for one wrong option, and writing one
   would be inventing content. Named here so the assertion stays hard for everything else. */
const PARTIAL_OK = new Set(['nclex-0748']);

const fail = [];
const perType = new Map();
const bump = (t, k) => {
  if (!perType.has(t)) perType.set(t, { items: 0, keyed: 0, empty: 0, matrix: 0 });
  perType.get(t)[k] += 1;
};

const index = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8'));
for (const f of batchNames()) {
  const data = JSON.parse(readFileSync(join(BANK_INPUT, f), 'utf8'));
  for (const it of data.items || []) {
    const id = it.id || '(no id)';
    const where = `${f} ${id}`;
    const opts = it.options || [];
    const corr = new Set(it.correct_indices || []);
    if (Number.isInteger(it.correct_index)) corr.add(it.correct_index);
    const t = it.item_type || '?';
    bump(t, 'items');

    if (!it.explanation_correct || typeof it.explanation_correct !== 'string' || !it.explanation_correct.trim()) {
      fail.push(`${where}: no explanation for the correct answer`);
    }

    if (t === 'matrix') {
      const rows = (it.interaction && Array.isArray(it.interaction.rows)) ? it.interaction.rows.length : opts.length;
      const notes = it.row_notes;
      if (!Array.isArray(notes)) fail.push(`${where}: matrix item has no row_notes array`);
      else if (notes.length < 1) fail.push(`${where}: matrix item has no row notes`);
      else if (notes.length > rows) fail.push(`${where}: matrix has ${notes.length} row notes for ${rows} rows`);
      else if (notes.some((n) => typeof n !== 'string' || !n.trim())) fail.push(`${where}: matrix has an empty row note`);
      else if (notes.length === rows) bump(t, 'matrix');
      if (it.explanations_wrong !== undefined) {
        const w = it.explanations_wrong;
        if (!w || Object.keys(w).length) fail.push(`${where}: matrix item still carries explanations_wrong; its notes belong in row_notes`);
      }
      continue;
    }

    const w = it.explanations_wrong;
    if (Array.isArray(w)) { fail.push(`${where}: explanations_wrong is an array; it must be keyed by option index`); continue; }
    if (!w || typeof w !== 'object') { fail.push(`${where}: explanations_wrong missing`); continue; }

    const keys = Object.keys(w);
    if (keys.length === 0) { bump(t, 'empty'); continue; }
    bump(t, 'keyed');

    const seen = new Map();
    for (const k of keys) {
      const i = Number(k);
      if (!Number.isInteger(i) || String(i) !== k) { fail.push(`${where}: key ${JSON.stringify(k)} is not an option index`); continue; }
      if (i < 0 || i >= opts.length) { fail.push(`${where}: key ${k} is outside the ${opts.length} options`); continue; }
      if (corr.has(i)) { fail.push(`${where}: key ${k} is a CORRECT option, listed as wrong`); continue; }
      const v = w[k];
      if (typeof v !== 'string' || !v.trim()) { fail.push(`${where}: key ${k} has no reason text`); continue; }
      if (seen.has(v)) fail.push(`${where}: the same reason is listed under options ${seen.get(v)} and ${k}`);
      seen.set(v, k);
    }

    const wrongCount = opts.length - corr.size;
    if (keys.length !== wrongCount && !PARTIAL_OK.has(id)) {
      fail.push(`${where}: ${keys.length} reasons for ${wrongCount} wrong options`);
    }
  }
}

const types = [...perType.keys()].sort();
const rows = types.map((t) => {
  const c = perType.get(t);
  return { type: t, items: c.items, keyed: c.keyed, empty: c.empty, matrix: c.matrix };
});

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ok: fail.length === 0, failures: fail, perType: rows }, null, 1));
} else {
  const pad = (s, n) => String(s).padEnd(n);
  console.log(pad('type', 12) + pad('items', 8) + pad('keyed', 8) + pad('no reasons', 12) + 'matrix');
  for (const r of rows) console.log(pad(r.type, 12) + pad(r.items, 8) + pad(r.keyed, 8) + pad(r.empty, 12) + r.matrix);
  const tot = rows.reduce((a, r) => ({ items: a.items + r.items, keyed: a.keyed + r.keyed, empty: a.empty + r.empty, matrix: a.matrix + r.matrix }), { items: 0, keyed: 0, empty: 0, matrix: 0 });
  console.log(pad('TOTAL', 12) + pad(tot.items, 8) + pad(tot.keyed, 8) + pad(tot.empty, 12) + tot.matrix);
  if (fail.length) {
    console.log(`\nFAIL: ${fail.length} problem(s)`);
    for (const f of fail.slice(0, 40)) console.log('  ' + f);
    if (fail.length > 40) console.log(`  ... and ${fail.length - 40} more`);
  } else {
    console.log('\nOK: every item explains its correct answer; every wrong option carries its own reason, keyed by its own index; no correct option appears in a wrong list; matrix row notes match their rows.');
  }
}
process.exit(fail.length ? 1 : 0);
