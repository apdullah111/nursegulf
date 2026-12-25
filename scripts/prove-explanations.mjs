#!/usr/bin/env node
/* Prints, for named items, what the review screen will show under each option.

   It runs the app's own loader (normalizeItem) over the exam payload the bundle emits and the app's
   own reader (readWrongExplanations) over the review payload the bundle emits, then prints the pair
   the renderer builds: ItemView and Review both print `options[i]` with `wrongExplanations[i]` for
   every key i. It also prints what the previous positional mapping would have shown, so the two can
   be compared on the same item.

   Needs tsx (not a dependency of the site): npx tsx scripts/prove-explanations.mjs gulf-0215 ...

   Run scripts/bank-bundle.mjs first: this reads src/generated/bank, not public/bank, so that what is
   proved is what the app loads.
*/
import fs from 'node:fs';
import path from 'node:path';

/* src/bank.ts calls import.meta.glob, which only Vite resolves, so the module cannot be imported
   as-is outside a Vite build. This runs the file with that single call neutralised: every line of
   normalizeItem and readWrongExplanations is the app's own, unchanged, and neither touches the glob. */
const src = fs.readFileSync(new URL('../src/bank.ts', import.meta.url), 'utf8')
  .replace(/import\.meta\.glob\(/g, '((..._a) => ({}))(');
const tmp = new URL('../src/.prove-bank.ts', import.meta.url);
fs.writeFileSync(tmp, src);
const { normalizeItem, readWrongExplanations } = await import('../src/.prove-bank.ts');

const argv = process.argv.slice(2);
const beforeRev = argv.includes('--before') ? argv[argv.indexOf('--before') + 1] : null;
const ids = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--before');

/* The array the item shipped before the re-key, read from a git revision, so the old pairing can be
   printed beside the new one on the same item. Optional: without --before only the current pairing
   is shown. */
let beforeById = null;
if (beforeRev) {
  const { execSync } = await import('node:child_process');
  const files = execSync('git ls-tree --name-only ' + beforeRev + ' public/bank/')
    .toString().trim().split('\n').filter((f) => /batch-.*\.json$/.test(f));
  beforeById = new Map();
  for (const f of files) {
    let data;
    try { data = JSON.parse(execSync('git show ' + beforeRev + ':' + f, { maxBuffer: 1 << 28 }).toString()); }
    catch { continue; }
    for (const it of data.items || []) beforeById.set(it.id, it);
  }
}
const gen = 'src/generated/bank';
const review = new Map();
for (const f of fs.readdirSync(gen).filter((n) => n.startsWith('review-group-'))) {
  const body = fs.readFileSync(path.join(gen, f), 'utf8');
  const json = body.slice(body.indexOf('= [') + 2, body.lastIndexOf('];') + 1);
  for (const [id, entry] of JSON.parse(json)) review.set(id, entry);
}
const exam = [];
for (const f of fs.readdirSync(gen).filter((n) => n.startsWith('exam-group-'))) {
  const body = fs.readFileSync(path.join(gen, f), 'utf8');
  const json = body.slice(body.indexOf('= [') + 2, body.lastIndexOf('];') + 1);
  for (const batch of JSON.parse(json)) exam.push(...batch.data.items);
}
const byId = new Map(exam.map((i) => [i.id, i]));
const L = 'ABCDEFGHI';

for (const id of ids) {
  const raw = byId.get(id);
  const entry = review.get(id);
  if (!raw) { console.log(`${id}: not found`); continue; }
  const item = normalizeItem(raw, 0);
  const mapped = readWrongExplanations(entry.w, item.options, item.correctIndices);
  /* the old behaviour, for comparison: number the array against the wrong options in order */
  const oldWay = {};
  const before = beforeById ? beforeById.get(id) : null;
  const texts = Array.isArray(before?.explanations_wrong) ? before.explanations_wrong : [];
  let w = 0;
  item.options.forEach((_, i) => { if (!item.correctIndices.includes(i)) { if (texts[w]) oldWay[i] = texts[w]; w += 1; } });

  console.log('='.repeat(78));
  console.log(`${id}  ${item.itemType}  correct: ${item.correctIndices.map((i) => L[i]).join(', ')}`);
  item.options.forEach((o, i) => {
    const good = item.correctIndices.includes(i);
    console.log(`  ${L[i]}${good ? ' [CORRECT]' : '          '} ${o}`);
    if (!good) {
      console.log(`      shown now : ${mapped[i] ? '"' + mapped[i] + '"' : '(no reason recorded for this option)'}`);
      if (beforeRev) console.log(`      the page showed (${beforeRev}): ${oldWay[i] ? '"' + oldWay[i] + '"' : '(nothing)'}`);
    }
  });
}
fs.rmSync(tmp, { force: true });
