#!/usr/bin/env node
/* Where the right answer sits on the page, checked against the real keys.
 *
 * The served bank carries no key (answers are stripped at build and come back one item at a time
 * from the account database), so the page shows options in a display order fixed when the bank
 * loads (dealOrders in src/interview-shuffle.mjs) and grades by the option's TEXT. This reads the
 * source bank, which still has the keys, applies that same display order, and asserts what a
 * reader will meet: the order is a permutation, option texts are distinct inside an item (a text
 * grade is ambiguous otherwise), and the right answer is spread across the collection - never one
 * position, never two, and on a set of eight or more every position the options have.
 *
 * Fact recorded so it is not rediscovered: the bank's own keys use only two of four positions
 * (188 keyed items in 7 collections: 64 at A, 124 at B, none at C or D; the general set is 24 of 24
 * at A). Position is a property of the author, not of the question, so the display order is dealt
 * here and the stored order must never be graded or exported as served. ng_reveal applies no
 * per-user check beyond being signed in.
 *
 * usage: check-option-dealing.mjs [bank.json] | --selftest
 */
import fs from 'node:fs';
import { dealOrders } from '../src/interview-shuffle.mjs';

const SALTS = JSON.parse(fs.readFileSync('src/interview-deal-salts.json', 'utf8'));
const saltOf = (id) => SALTS[id] || 0;

export function problemsOf(bank, deal = (items, salt) => dealOrders(items, salt)) {
  const out = [];
  const lines = [];
  for (const c of bank.collections || []) {
    const items = (c.items || []).filter((i) => i && i.id && Array.isArray(i.options) && i.options.length >= 2);
    if (!items.length) continue;
    const orders = deal(items, saltOf(c.id));
    const seen = new Map();
    let keyed = 0;
    let widest = 0;
    for (const it of items) {
      const m = it.options.length;
      if (m > widest) widest = m;
      const order = orders.get(it.id);
      if (!Array.isArray(order) || order.length !== m || [...order].sort((a, b) => a - b).some((v, i) => v !== i)) {
        out.push(`${c.id}/${it.id}: the display order is not a permutation of its ${m} options`);
        continue;
      }
      if (new Set(it.options).size !== m) out.push(`${c.id}/${it.id}: two options have the same text, so a text grade is ambiguous`);
      if (!Number.isInteger(it.correct)) continue;
      if (it.correct < 0 || it.correct >= m) { out.push(`${c.id}/${it.id}: key ${it.correct} is outside its ${m} options`); continue; }
      const at = order.indexOf(it.correct);
      if (it.options[order[at]] !== it.options[it.correct]) out.push(`${c.id}/${it.id}: the key does not follow its option`);
      seen.set(at, (seen.get(at) || 0) + 1);
      keyed += 1;
    }
    if (!keyed) continue;
    const used = [...seen.keys()].sort();
    lines.push(`${c.id.padEnd(30)} keyed ${String(keyed).padStart(3)}  displayed positions ${used.join(',')}  counts ${[...seen.entries()].sort((a, b) => a[0] - b[0]).map(([p, n]) => `${p}:${n}`).join(' ')}`);
    const top = Math.max(...seen.values());
    if (keyed >= 20 && top / keyed > 0.4) out.push(`${c.id}: one position holds ${top} of ${keyed} right answers (${Math.round((top / keyed) * 100)}%, limit 40%)`);
    if (keyed >= 3 && used.length < 3) out.push(`${c.id}: the right answer lands on ${used.length} position(s) across ${keyed} keyed items`);
    if (keyed >= 4 && used.length < Math.min(widest, 3 + (keyed >= 8 ? 1 : 0))) out.push(`${c.id}: only ${used.length} of ${widest} positions are ever right across ${keyed} keyed items`);
  }
  return { out, lines };
}

function wiring() {
  const out = [];
  const ts = fs.readFileSync('src/interview.ts', 'utf8');
  const tsx = fs.readFileSync('src/Interview.tsx', 'utf8');
  if (!/dealOrders\s*\(/.test(ts)) out.push('src/interview.ts does not deal the display order');
  if (!/export const gradesRight/.test(ts) || !/options\[pick\]\s*===\s*i\.correctText/.test(ts)) out.push('src/interview.ts: the verdict is not read from the option text');
  if (/item\.correct\b/.test(tsx)) out.push('src/Interview.tsx grades or marks by item.correct, a position');
  if (!/gradesRight\(item,/.test(tsx)) out.push('src/Interview.tsx does not grade through gradesRight');
  if (!/scheduleKeyNotify\(\)/.test(ts)) out.push('src/interview.ts notifies per key, not per batch');
  return out;
}

function main() {
if (process.argv.includes('--selftest')) {
  const bank = JSON.parse(fs.readFileSync('public/interview/bank.json', 'utf8'));
  const real = problemsOf(bank);
  const onePosition = () => new Map();
  const identity = (items) => new Map(items.map((i) => [i.id, i.options.map((_, j) => j)]));
  const dup = JSON.parse(JSON.stringify(bank));
  dup.collections[0].items[0].options[1] = dup.collections[0].items[0].options[0];
  const cases = [
    ['no display order', problemsOf(bank, onePosition).out],
    ['the stored order served as is', problemsOf(bank, identity).out],
    ['two identical option texts', problemsOf(dup).out],
  ];
  let ok = real.out.length === 0;
  for (const [n, p] of cases) { console.log(`selftest ${n}: ${p.length ? 'refused' : 'NOT REFUSED'}`); if (!p.length) ok = false; }
  process.exit(ok ? 0 : 1);
}

const file = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'public/interview/bank.json';
const { out, lines } = problemsOf(JSON.parse(fs.readFileSync(file, 'utf8')));
const all = [...out, ...(file === 'public/interview/bank.json' ? wiring() : [])];
console.log(lines.join('\n'));
if (all.length) { console.error('check-option-dealing: FAILED'); all.forEach((p) => console.error(' - ' + p)); process.exit(1); }
console.log(`check-option-dealing: ok, ${lines.length} keyed collection(s)`);
}
if (process.argv[1] && process.argv[1].endsWith('check-option-dealing.mjs')) main();
