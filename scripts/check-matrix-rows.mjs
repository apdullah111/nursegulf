/**
 * Every matrix item must grade from its own grid.
 *
 * The client grades a matrix item row by row from interaction.rows[i].correct, and matrixRows()
 * falls back to `?? 0` when a row carries nothing, so a blank row silently marks column 0 correct
 * for that row. The served key table is not a substitute: it holds payloads for only some of the
 * matrix items, and an item must be gradable without it.
 *
 * Fails when any matrix item has a row whose `correct` is not an integer inside its column range.
 */
import fs from 'node:fs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';
const dir = process.argv[2] || BANK_INPUT;
const problems = [];
let items = 0, rows = 0;
const files = fs.readdirSync(dir).filter((x) => /^batch-\d+\.json$/.test(x)).sort();
/* A check that walks nothing passes on nothing. On 14 December this one printed "0 bowtie items, all
   separable" against a directory the bank's files had just moved out of, and exited 0 - the exact
   failure it exists to catch, wearing its own green. An empty population is a broken invocation, not
   a clean bank. */
if (!files.length) {
  console.error(`check-matrix-rows: no batch files in ${dir}. The bank's input is bank-input/; an empty directory here means the check walked nothing, so it cannot report a clean bank.`);
  process.exit(2);
}
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8'));
  for (const it of j.items || []) {
    if (it.item_type !== 'matrix') continue;
    items++;
    const cols = (it.interaction?.columns || []).map((c) => (typeof c === 'string' ? c : c?.name ?? c?.label));
    const rs = it.interaction?.rows || [];
    if (!rs.length) { problems.push(it.id + ': no grid rows'); continue; }
    rs.forEach((r, i) => {
      rows++;
      const c = r?.correct;
      if (!Number.isInteger(c) || c < 0 || c >= cols.length) {
        problems.push(it.id + ' row ' + i + ' (' + (r?.text ?? r?.label ?? '') + '): correct=' + JSON.stringify(c) + ' of ' + cols.length + ' columns');
      }
    });
  }
}
if (problems.length) {
  console.error('check-matrix-rows: ' + problems.length + ' row(s) cannot grade from the item');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log('check-matrix-rows: ok, ' + items + ' matrix items, ' + rows + ' rows all carry an explicit correct column');
