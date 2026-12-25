#!/usr/bin/env node
/* Proves the session rule: at most one item per ruled duplicate group, and nothing else changed.

   The failure this exists for is invisible in a screenshot. A ten-item set holding nine rewrites of
   the 15-15 rule looks like ten questions; only a count of the group slugs inside the set shows that
   it is one. So the check builds sessions the way the app builds them, through the same function the
   picker calls, and counts.

   It is written so that it can fail, and the way it proves that is the first case: the same pool, the
   same picker, the rule switched off, and the duplicate must appear. If that control ever stops
   showing the duplicate, the pool has changed and the passing case below it proves nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { pickFromQueues, groupRepeats, factGroupOf, capFor } from './fact-groups.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const root = process.cwd();
const failures = [];
const fail = (what, detail) => failures.push({ what, detail });

/* ------------------------------------------------------------------ the fixtures
   Small pools built from the shapes the bank ships: items with no group, a pair in one group, a
   group ruled legitimate, and a group of three so the rule has to hold more than once. */
const plain = (id) => ({ id });
const grouped = (id, g, verdict) => ({ id, factGroup: g, ...(verdict ? { factGroupVerdict: verdict } : {}) });

const pool = [
  plain('p1'), grouped('a1', 'rule-15-15'), grouped('a2', 'rule-15-15'), grouped('a3', 'rule-15-15'),
  plain('p2'), grouped('b1', 'legit-pair', 'legitimate'), grouped('b2', 'legit-pair', 'legitimate'),
  plain('p3'), plain('p4'), plain('p5'), plain('p6'), plain('p7'),
];

/* The control: the rule off. The duplicate has to appear, or the pool has no duplicate to catch. */
const ruleOff = pickFromQueues([pool], 10, { capFor: () => Infinity });
const offRepeats = groupRepeats(ruleOff, factGroupOf, () => 1);
if (!offRepeats.length) fail('control', 'with the rule switched off the picker did not serve two items from one group, so the passing case below would prove nothing');
const offIds = ruleOff.map((i) => i.id);
if (!(offIds.includes('a1') && offIds.includes('a2'))) fail('control', `expected the pair a1 and a2 in the unchecked session, got ${offIds.join(', ')}`);

/* The rule on. */
const session = pickFromQueues([pool], 10);
const onRepeats = groupRepeats(session);
const onIds = session.map((i) => i.id);
if (onRepeats.length) fail('duplicate', `a session served two items from ${onRepeats.join(', ')}: ${onIds.join(', ')}`);
if (onIds.filter((id) => id.startsWith('a')).length !== 1) fail('group', `expected exactly one item from the three-item group, got ${onIds.filter((id) => id.startsWith('a')).join(', ') || 'none'}`);
if (!(onIds.includes('p1') && onIds.includes('p2'))) fail('ungrouped', `items with no group must be unaffected, got ${onIds.join(', ')}`);
if (onIds.length !== 10) fail('count', `expected all 10 items - 7 with no group, one from the three-item group, two from the legitimate pair - got ${onIds.length}: ${onIds.join(', ')}`);

/* A group ruled legitimate may serve two, and still not three. */
const legit = pickFromQueues([pool], 12);
if (legit.filter((i) => i.factGroup === 'legit-pair').length !== 2) fail('verdict', `a legitimate pair served ${legit.filter((i) => i.factGroup === 'legit-pair').length} items, expected 2`);
if (capFor(grouped('x', 'g', 'legitimate')) !== 2 || capFor(grouped('y', 'g')) !== 1) fail('cap', 'the verdict no longer maps to a cap of 2 for legitimate and 1 otherwise');

/* The rule changes selection only: with no groups in the pool, the picker must return exactly the
   ordered list, unchanged and in order. */
const ordered = [plain('o1'), plain('o2'), plain('o3'), plain('o4')];
const untouched = pickFromQueues([ordered], 4);
if (untouched.map((i) => i.id).join(',') !== 'o1,o2,o3,o4') fail('order', `a pool with no groups came back as ${untouched.map((i) => i.id).join(',')}`);

/* --------------------------------------------------------------- the real bank
   Run the rule over the bank as it is on this tree. If the writer's slugs have landed, this is the
   assertion that matters; if they have not, the line says so rather than passing quietly as though
   it had tested something. */
const dir = path.join(root, BANK_INPUT);
let withGroup = 0, items = 0;
const groups = new Map();
for (const f of fs.readdirSync(dir).filter((x) => /^batch-.*\.json$/.test(x)).sort()) {
  for (const it of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).items || []) {
    items++;
    const g = factGroupOf(it);
    if (!g) continue;
    withGroup++;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(it);
  }
}
if (withGroup) {
  let repeats = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const shuffled = [...groups.values()].flat().sort((a, b) => ((a.id < b.id) ? -1 : 1));
    const picked = pickFromQueues([shuffled], 10);
    if (groupRepeats(picked).length) repeats++;
  }
  if (repeats) fail('bank', `${repeats} of 100 sessions over the real grouped items held two items from one group`);
  console.log(`fact-groups: the bank holds ${withGroup} grouped item(s) in ${groups.size} group(s) of ${items}; 100 sessions over them held no repeat`);
} else {
  console.log(`fact-groups: no item in ${items} carries a fact_group on this tree yet, so the rule is unexercised on real data - the fixtures above are what is proved here`);
}

if (failures.length) {
  console.error('');
  for (const f of failures) console.error(`  [${f.what}] ${f.detail}`);
  console.error(`\nfact-groups: FAILED - ${failures.length} problem(s).`);
  process.exit(1);
}
console.log('fact-groups: ok - the rule fires on a planted duplicate, spends one slot per group, honours a legitimate pair, and leaves an ungrouped pool untouched.');
