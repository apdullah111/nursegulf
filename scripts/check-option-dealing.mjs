/* Where the answer key lands, checked on the artefact that is served.
 *
 * The served bank carries no key, so this reads the same dealing the page uses
 * (dealTargets in src/interview-shuffle.mjs) straight off the built bank.json and asserts what the
 * display will do: every target inside its item's options, and the targets across a collection
 * spread over more than one or two positions. A set whose keys all land on one position is
 * answerable by pressing A; one that uses two is answerable by pressing A or B. Both pass a
 * per-item shuffle and both are the fault this guards.
 *
 * Also records the underlying data fact: the bank's own keys were written with only two of four
 * positions in use, so the spread here comes from the dealing, not from the data.
 */
import { readFileSync } from 'node:fs';
import { dealTargets } from '../src/interview-shuffle.mjs';

const path = process.argv[2] || 'public/interview/bank.json';
const bank = JSON.parse(readFileSync(path, 'utf8'));
const problems = [];
const rows = [];
let keyed = 0, dist = { 0: 0, 1: 0, 2: 0, 3: 0 }, keyedColls = 0;

for (const c of bank.collections || []) {
  const items = (c.items || []).filter((i) => i && i.id && Array.isArray(i.options) && i.options.length >= 2);
  if (!items.length) continue;
  const targets = dealTargets(items);
  const seen = new Set();
  const m = items[0].options.length;
  for (const it of items) {
    const t = targets.get(it.id);
    if (typeof t !== 'number' || t < 0 || t >= it.options.length) {
      problems.push(`${c.id}: ${it.id} dealt to ${t} outside 0..${it.options.length - 1}`);
      continue;
    }
    seen.add(t);
  }
  const need = Math.min(3, items.length, m);
  if (seen.size < need) problems.push(`${c.id}: keys land on ${[...seen].sort().join(',')} only (${seen.size} of ${need} positions needed across ${items.length} items)`);
  if (items.length >= 4 && seen.size < 3) problems.push(`${c.id}: ${items.length} items but only ${seen.size} distinct key positions`);
  rows.push(`${c.id.padEnd(34)} items ${String(items.length).padStart(3)}  m ${m}  positions ${[...seen].sort().join(',')}`);
  const withKey = (c.items || []).filter((i) => typeof i.correct === 'number');
  if (withKey.length) {
    keyedColls += 1;
    for (const it of withKey) { keyed += 1; dist[it.correct] = (dist[it.correct] || 0) + 1; }
  }
}

console.log(rows.join('\n'));
console.log(`\ncollections checked: ${rows.length}`);
console.log(`source keys still in this artefact: ${keyed} item(s) in ${keyedColls} collection(s)` + (keyed ? `  distribution ${JSON.stringify(dist)}` : ' (answers stripped, as served)'));
const general = (bank.collections || []).find((c) => c.id === 'general');
if (general) {
  const items = (general.items || []).filter((i) => i && i.id && Array.isArray(i.options) && i.options.length >= 2);
  const seen = new Set([...dealTargets(items).values()]);
  if (items.length >= 4 && seen.size < 4) problems.push(`general: only ${seen.size} of 4 positions used across ${items.length} items`);
  console.log(`general: ${items.length} items, positions used ${[...seen].sort().join(',')}`);
}
if (problems.length) { console.log('\nFAIL'); problems.forEach((p) => console.log(' - ' + p)); process.exit(1); }
console.log('\nOK: every dealt target in range, every collection spread over more than two positions.');
