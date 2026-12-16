#!/usr/bin/env node
/* Asserts the duplicate-family rule the draw depends on, against the baseline that carries it.

   Three things are checked, and each one is a way the rule could be green while doing nothing:

     1. the data - every family says how a draw treats it, a one-per-draw family names a kept member
        that is actually in it, and the counts still match what the guard prints (34 families, 75
        items);
     2. the behaviour - a pool holding every member of a capped family comes back with one member,
        the kept one, and the siblings are named; a family whose kept member is absent still
        contributes one member rather than none; a coexist family comes back whole;
     3. the blast radius - the filter is wired into the two draw functions and nowhere else, so
        browsing a section still shows every item, which is the whole point of not deleting anything.

   A rule that quietly filtered the browse list would look identical in the data and be a different
   product. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFamilyTable, familyGroupOf, oneMemberPerFamily, heldBack } from './family-draw.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const baseline = JSON.parse(read('scripts/duplicate-stems-baseline.json'));
const table = buildFamilyTable(baseline);
const families = baseline.families || [];

let failed = 0;
const fail = (msg) => { console.error('  FAIL ' + msg); failed += 1; };
const ok = (msg) => console.log('  ok   ' + msg);

/* 1. the data */
const items = families.reduce((n, f) => n + (f.ids || []).length, 0);
if (families.length !== 34) fail(`expected 34 families in the baseline, found ${families.length}`);
else ok(`34 families, ${items} items, as the guard reports`);
if (items !== 75) fail(`expected 75 items across the families, found ${items}`);

let capped = 0;
let coexist = 0;
for (const fam of families) {
  const ids = fam.ids || [];
  if (fam.coexist === true) {
    coexist += 1;
    if (!fam.coexist_why) fail(`family ${ids.join(' ')} says coexist without a reason`);
    if (fam.keeps) fail(`family ${ids.join(' ')} both coexists and names a keeps`);
  } else {
    capped += 1;
    if (!ids.includes(fam.keeps)) fail(`family ${ids.join(' ')} keeps "${fam.keeps}", which is not in it`);
    if (!fam.why) fail(`family ${ids.join(' ')} names a keeps with no reason`);
  }
}
if (capped + coexist === 34) ok(`${capped} one-per-draw families, ${coexist} coexist families, every one with its reason`);

/* 2. the behaviour */
const fake = (ids) => ids.map((id) => ({ id, stem: id }));
let cappedChecked = 0;
let coexistChecked = 0;
for (const fam of families) {
  const ids = fam.ids || [];
  const pool = fake(ids);
  const kept = oneMemberPerFamily(pool, table);
  const dropped = heldBack(kept);
  if (fam.coexist === true) {
    coexistChecked += 1;
    if (kept.length !== ids.length) fail(`coexist family ${ids.join(' ')} lost ${ids.length - kept.length} member(s)`);
    if (familyGroupOf({ id: ids[0] }, table)) fail(`coexist family ${ids.join(' ')} still reports a family group, so a queue would cap it`);
    continue;
  }
  cappedChecked += 1;
  if (kept.length !== 1) { fail(`family ${ids.join(' ')} returned ${kept.length} items, expected 1`); continue; }
  if (kept[0].id !== fam.keeps) fail(`family ${ids.join(' ')} kept ${kept[0].id}, expected ${fam.keeps}`);
  if (dropped.length !== ids.length - 1) fail(`family ${ids.join(' ')} held back ${dropped.length}, expected ${ids.length - 1}`);
  const key = familyGroupOf({ id: kept[0].id }, table);
  if (!key) fail(`family ${ids.join(' ')} kept ${kept[0].id} but reports no family group, so a queue would not cap it`);
}
if (cappedChecked === capped && coexistChecked === coexist) {
  ok(`${capped} capped families each return one member, the kept one, with the siblings named`);
  ok(`${coexist} coexist families return whole and report no group`);
}

/* the worked example the change is judged on: one family, every member in the pool */
const example = families.find((f) => !f.coexist && (f.ids || []).length >= 3);
if (!example) fail('no capped family with three or more members to demonstrate on');
else {
  const kept = oneMemberPerFamily(fake(example.ids), table);
  const dropped = heldBack(kept);
  console.log(`  draw  ${example.ids.join(' ')} -> ${kept.map((i) => i.id).join(' ')}, held back ${dropped.join(' ') || 'none'}`);
  if (kept.length === 1 && kept[0].id === example.keeps && dropped.length === example.ids.length - 1) {
    ok(`a draw that would have served ${example.ids.length} members of one family now serves one`);
  } else fail('the worked example did not reduce to the kept member');
}

/* the scoped draw: the kept member is not in this pool */
const scoped = families.find((f) => !f.coexist && (f.ids || []).length >= 2);
if (scoped) {
  const without = scoped.ids.filter((id) => id !== scoped.keeps);
  const kept = oneMemberPerFamily(fake(without), table);
  if (kept.length === 1) ok(`a draw scoped away from ${scoped.keeps} still serves one member of its family (${kept[0].id})`);
  else fail(`a scoped draw lost the family entirely: ${kept.length} members from ${without.join(' ')}`);
}

/* items in no family are untouched */
const free = fake(['gulf-0001', 'nclex-0001', 'gulf-1646']);
if (oneMemberPerFamily(free, table).length === free.length) ok('items in no family pass through untouched');
else fail('the filter dropped an item that belongs to no family');

/* 2b. the real bank: the same rule over every item the build ships */
const bankDir = path.join(root, 'bank-input');
const realItems = [];
for (const f of fs.readdirSync(bankDir).filter((n) => /^batch-.*\.json$/.test(n)).sort()) {
  const doc = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
  for (const it of doc.items || []) realItems.push(it);
}
const realKept = oneMemberPerFamily(realItems, table);
const realDropped = heldBack(realKept);
const cappedMembers = families.filter((f) => !f.coexist).reduce((n, f) => n + f.ids.length, 0);
if (realKept.length !== realItems.length - realDropped.length) fail('the real-bank filter lost items it did not report as held back');
if (realDropped.length !== cappedMembers - capped) fail(`the real bank held back ${realDropped.length} item(s); ${cappedMembers} capped members minus ${capped} kept is ${cappedMembers - capped}`);
else ok(`the real bank: ${realItems.length} items, ${realDropped.length} held back from a draw, ${realKept.length} still drawable`);
const perFamily = new Map();
for (const it of realKept) {
  const g = familyGroupOf(it, table);
  if (!g) continue;
  perFamily.set(g, (perFamily.get(g) || 0) + 1);
}
const over = [...perFamily.entries()].filter(([, n]) => n > 1);
if (over.length) fail(`a filtered pool still holds two members of ${over.map(([g]) => g).join(', ')}`);
else ok(`no capped family contributes more than one member to a draw (${perFamily.size} families in the pool)`);
for (const id of realDropped) {
  const row = table.byId.get(id);
  if (!row || row.coexist) { fail(`${id} was held back but belongs to no capped family`); break; }
}
const stillThere = new Set(realItems.map((i) => i.id));
if (realDropped.every((id) => stillThere.has(id))) ok('every held-back item is still in the bank, so a browse of its section still shows it');
else fail('a held-back item left the bank');

/* 3. the blast radius */
const bank = read('src/bank.ts');
/* Name the call sites, not just their number. A count breaks the day somebody legitimately adds one
   and says only "3", which is the message that makes a guard get deleted; naming the function that
   gained the call says whether it is the draw or the browse list that changed. */
const callSites = [];
{
  const lines = bank.split('\n');
  let enclosing = '(top level)';
  lines.forEach((line, index) => {
    const decl = line.match(/^(?:export\s+)?function\s+(\w+)/) || line.match(/^(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\(/);
    if (decl) enclosing = decl[1];
    if (/oneMemberPerFamily\(/.test(line)) callSites.push({ fn: enclosing, line: index + 1 });
  });
}
const callFns = callSites.map((c) => c.fn).sort();
const allowed = ['pickItems', 'pickMixed'];
const unexpected = callSites.filter((c) => !allowed.includes(c.fn));
if (unexpected.length) {
  fail(`src/bank.ts calls oneMemberPerFamily outside the draw: ${unexpected.map((c) => `${c.fn}() at line ${c.line}`).join(', ')}. `
    + 'It belongs in pickItems and pickMixed only, because anywhere else is a path that shows a reader a filtered bank.');
} else if (callFns.length !== allowed.length || callFns.some((f, i) => f !== allowed[i])) {
  fail(`src/bank.ts calls oneMemberPerFamily from ${callFns.join(', ') || 'nowhere'}; expected exactly pickItems and pickMixed`);
} else {
  ok('the filter is wired into pickItems and pickMixed and nowhere else');
}
if (!/pickFromQueues\(\[shuffled\], count, \{ groupOf: familyGroupOf \}\)/.test(bank)) fail('pickItems does not pass the family group to the queue');
if (!/pickFromQueues\(\[\.\.\.by\.values\(\)\]\.map\(order\), count, \{ groupOf: familyGroupOf \}\)/.test(bank)) fail('pickMixed does not pass the family group to the queue');
const app = read('src/App.tsx');
if (!/pickExamSet\(oneMemberPerFamily(<Item>)?\(rpool\), n, GULF_WEIGHTS, readSeen\(\)\)/.test(app)) fail('the blueprint exam does not filter its pool');
else ok('the blueprint exam filters its pool before assembling the paper');

if (failed) {
  console.error(`family-draw-test: FAILED, ${failed} problem(s)`);
  process.exit(1);
}
console.log('family-draw-test: ok - the families are recorded, one member per family per draw, and the browse list is untouched');
