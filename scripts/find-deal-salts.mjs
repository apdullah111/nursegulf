#!/usr/bin/env node
/* Picks, for each keyed collection, the first salt whose display order spreads that collection's
   real keys: no position over 40% (20+ keys), every position on 8+ keys, at least three positions
   on any keyed set of three or more. Writes src/interview-deal-salts.json. Run it when a keyed
   collection grows; check-option-dealing.mjs fails the build until you do. */
import fs from 'node:fs';
import { problemsOf } from './check-option-dealing.mjs';
import { dealOrders } from '../src/interview-shuffle.mjs';
const bank = JSON.parse(fs.readFileSync('public/interview/bank.json', 'utf8'));
const salts = {};
for (const c of bank.collections || []) {
  if (!(c.items || []).some((i) => Number.isInteger(i.correct))) continue;
  let found = null;
  for (let s = 0; s < 20000 && found === null; s += 1) {
    const r = problemsOf({ collections: [c] }, (items) => dealOrders(items, s));
    if (!r.out.length) found = s;
  }
  if (found === null) { console.error(`no salt spreads ${c.id}`); process.exit(1); }
  salts[c.id] = found;
}
fs.writeFileSync('src/interview-deal-salts.json', JSON.stringify(salts, null, 1) + '\n');
console.log(JSON.stringify(salts));
