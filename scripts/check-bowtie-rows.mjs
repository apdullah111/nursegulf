/**
 * Every bowtie item must be gradable from its own buckets, with the buckets separable.
 *
 * The client grades a bowtie item bucket by bucket: bowtieBuckets() walks interaction.buckets in
 * order and looks up the row whose bucket matches, then grade() takes two answer slots per bucket
 * and compares them as a set against that row's correct_indices. A bucket with no row, a row with
 * no bucket, a bucket that does not hold exactly two indices, an index outside the options, or an
 * index claimed by two buckets all break that comparison silently: the candidate's correct answer
 * is marked wrong, or a bucket can never be satisfied.
 *
 * Fails when any of those hold.
 */
import fs from 'node:fs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';
const dir = process.argv[2] || BANK_INPUT;
const problems = [];
let items = 0, buckets = 0, indices = 0;
const files = fs.readdirSync(dir).filter((x) => /^batch-\d+\.json$/.test(x)).sort();
/* A check that walks nothing passes on nothing. On 14 December this one printed "0 bowtie items, all
   separable" against a directory the bank's files had just moved out of, and exited 0 - the exact
   failure it exists to catch, wearing its own green. An empty population is a broken invocation, not
   a clean bank. */
if (!files.length) {
  console.error(`check-bowtie-rows: no batch files in ${dir}. The bank's input is bank-input/; an empty directory here means the check walked nothing, so it cannot report a clean bank.`);
  process.exit(2);
}
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8'));
  for (const it of j.items || []) {
    if (it.item_type !== 'bowtie') continue;
    items++;
    const I = it.interaction || {};
    const names = Array.isArray(I.buckets) ? I.buckets : [];
    const rows = Array.isArray(I.rows) ? I.rows : [];
    const n = (it.options || []).length;
    if (!names.length) { problems.push(it.id + ': no buckets'); continue; }
    if (!rows.length) { problems.push(it.id + ': no grid rows'); continue; }
    if (n !== names.length * 3) problems.push(it.id + ': ' + n + ' options for ' + names.length + ' buckets, expected ' + names.length * 3);
    const rowNames = rows.map((r) => String(r.bucket));
    if (new Set(rowNames).size !== rowNames.length) problems.push(it.id + ': more than one row for the same bucket');
    const claimed = new Map();
    for (const name of names) {
      const row = rows.find((r) => String(r.bucket) === String(name));
      if (!row) { problems.push(it.id + ': bucket ' + name + ' has no row'); continue; }
      const idx = Array.isArray(row.correct_indices) ? row.correct_indices : [];
      buckets++;
      if (idx.length !== 2) problems.push(it.id + ' bucket ' + name + ': ' + idx.length + ' correct indices, expected 2');
      for (const i of idx) {
        indices++;
        if (!Number.isInteger(i) || i < 0 || i >= n) { problems.push(it.id + ' bucket ' + name + ': index ' + JSON.stringify(i) + ' outside 0..' + (n - 1)); continue; }
        if (claimed.has(i)) problems.push(it.id + ': index ' + i + ' claimed by ' + claimed.get(i) + ' and ' + name);
        else claimed.set(i, name);
      }
    }
    for (const r of rows) if (!names.map(String).includes(String(r.bucket))) problems.push(it.id + ': row bucket ' + r.bucket + ' is not in buckets');
    const key = [...(it.correct_indices || [])].map(Number).sort((a, b) => a - b);
    const union = [...claimed.keys()].sort((a, b) => a - b);
    if (JSON.stringify(key) !== JSON.stringify(union)) problems.push(it.id + ': item key ' + JSON.stringify(key) + ' does not equal the union of the buckets ' + JSON.stringify(union));
  }
}
if (problems.length) {
  console.error('check-bowtie-rows: ' + problems.length + ' problem(s)');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('check-bowtie-rows: ok, ' + items + ' bowtie items, ' + buckets + ' buckets, ' + indices + ' keyed indices, all separable');
