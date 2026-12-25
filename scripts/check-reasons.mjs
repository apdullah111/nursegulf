#!/usr/bin/env node
/*
 * Every wrong-option reason must belong to the option it is printed under.
 *
 * The defect this exists to make impossible: reasons were stored as a bare array and assigned onto
 * the item positionally, so the review block listed one option's reason under another and could
 * print the correct answer as wrong. The bank now keys each reason by option index. This check reads
 * the bank files the site serves and asserts, over every mcq and sata item:
 *   1. explanations_wrong is an object keyed by option index, never an array
 *   2. every key is an integer inside the item's option range
 *   3. no key names a correct option: the correct answer can never appear in the wrong list
 *   4. every value is a non-empty string, and no reason is listed under two options
 *   5. every distractor carries a reason, except for the named exception below
 *   6. an item that has distractors carries reasons at all. This one is here because it happened: a
 *      re-key dropped every reason on 97 items and this file still reported "failing 0", because an
 *      item with an empty reason map was skipped as if it had nothing to check. 291 reasons went
 *      missing behind a green light. A whole item's worth of reasons is the loudest failure there
 *      is, and it now counts as one.
 *
 * A green light that cannot go red is worse than no check at all, and this file learned that the
 * hard way: it used to read the array, so when the shape changed it skipped every item and printed
 * "failing 0" while asserting nothing. THE SELF-TEST BELOW IS THE POINT OF THIS FILE. Every run
 * first inspects a deliberately broken fixture and requires the checker to reject it; if the
 * fixture passes, the checker has stopped looking at the data and this run fails instead of
 * reporting a clean bank. Do not remove it, and add a rule to it whenever you add a rule here.
 *
 * Scope: mcq and sata. Matrix items carry per-row notes, not per-option reasons, and are checked
 * against their rows by scripts/check-bank-explanations.mjs, which covers every item type.
 *
 * usage: node scripts/check-reasons.mjs [--dir bank-input] [--json]
 * exit 1 on any failing item or a failed self-test, 2 on a bad argument.
 */

import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

/* Items whose reason list never held one reason per wrong option. Their reasons are correctly
   keyed; the count is short because the bank has no reason for one wrong option, and writing one
   would be inventing content. */
const PARTIAL_OK = new Set(['nclex-0748']);

function inspect(raw, file) {
  const failures = [];
  const id = String(raw.id || '?');
  const options = Array.isArray(raw.options) ? raw.options.map(String) : [];
  const correct = Array.isArray(raw.correct_indices) ? raw.correct_indices.map(Number) : [];
  if (Number.isFinite(Number(raw.correct_index)) && !correct.includes(Number(raw.correct_index))) {
    correct.unshift(Number(raw.correct_index));
  }
  const type = String(raw.item_type || 'mcq');
  if (type !== 'mcq' && type !== 'sata') return { scored: false, carrying: false, failures };

  const w = raw.explanations_wrong;
  if (Array.isArray(w)) {
    failures.push({ file, id, rule: 'array-shape', detail: 'explanations_wrong is an array; it must be keyed by option index' });
    return { scored: true, carrying: true, failures };
  }
  const distractors = options.map((_, i) => i).filter((i) => !correct.includes(i));
  if (!w || typeof w !== 'object' || !Object.keys(w).length) {
    if (distractors.length && !PARTIAL_OK.has(id)) {
      failures.push({ file, id, rule: 'missing-all', detail: `no wrong-option reasons at all for ${distractors.length} distractor(s)` });
    }
    return { scored: true, carrying: false, failures };
  }

  const keys = Object.keys(w);

  const seen = new Map();
  for (const k of keys) {
    const i = Number(k);
    if (!Number.isInteger(i) || String(i) !== k) {
      failures.push({ file, id, rule: 'key-not-index', detail: `${JSON.stringify(k)} is not an option index` });
      continue;
    }
    if (i < 0 || i >= options.length) {
      failures.push({ file, id, rule: 'key-out-of-range', detail: `key ${k} is outside the ${options.length} options` });
      continue;
    }
    if (correct.includes(i)) {
      failures.push({ file, id, rule: 'correct-has-reason', detail: `option ${k} is correct and carries a reason` });
    }
    const t = String(w[k] == null ? '' : w[k]).trim();
    if (!t) { failures.push({ file, id, rule: 'empty', detail: `option ${k} has no reason text` }); continue; }
    if (seen.has(t)) {
      failures.push({ file, id, rule: 'duplicate-reason', detail: `the same reason is under options ${seen.get(t)} and ${k}` });
    } else seen.set(t, k);
  }

  if (keys.length !== distractors.length && !PARTIAL_OK.has(id)) {
    failures.push({ file, id, rule: 'count', detail: `${keys.length} reason(s) for ${distractors.length} distractor(s)` });
  }
  return { scored: true, carrying: true, failures };
}

/* The fixture is the point. Each case must produce the rule it is built to break. If any case comes
   back clean, the checker is no longer reading what it claims to read, and the run fails. */
let SELF_TEST_COUNT = 0;

function selfTest() {
  const base = {
    id: 'fixture', item_type: 'mcq',
    options: ['correct one', 'wrong one', 'wrong two', 'wrong three'],
    correct_index: 0, correct_indices: [0],
  };
  const cases = [
    ['a reason under the correct option', { ...base, explanations_wrong: { '0': 'argues for the right answer', '1': 'a', '2': 'b', '3': 'c' } }, 'correct-has-reason'],
    ['the same reason under two options', { ...base, explanations_wrong: { '1': 'same text', '2': 'same text', '3': 'c' } }, 'duplicate-reason'],
    ['a key outside the option range', { ...base, explanations_wrong: { '1': 'a', '2': 'b', '9': 'c' } }, 'key-out-of-range'],
    ['an empty reason', { ...base, explanations_wrong: { '1': 'a', '2': '   ', '3': 'c' } }, 'empty'],
    ['the old positional array', { ...base, explanations_wrong: ['a', 'b', 'c'] }, 'array-shape'],
    ['a reason missing from a distractor', { ...base, explanations_wrong: { '1': 'a', '2': 'b' } }, 'count'],
    ['an item whose reasons are all gone', { ...base, explanations_wrong: {} }, 'missing-all'],
    ['an item with no explanations_wrong field at all', { ...base }, 'missing-all'],
  ];
  const missed = [];
  for (const [what, item, rule] of cases) {
    const got = inspect(item, 'fixture.json').failures.map((f) => f.rule);
    if (!got.includes(rule)) missed.push(`${what} (expected ${rule}, got ${got.join(',') || 'nothing'})`);
  }
  SELF_TEST_COUNT = cases.length;
  return missed;
}

const args = process.argv.slice(2);
let dir = BANK_INPUT;
let asJson = false;
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--dir') { dir = args[++i]; continue; }
  if (a === '--json') { asJson = true; continue; }
  if (a === '-h' || a === '--help') {
    console.log('usage: node scripts/check-reasons.mjs [--dir bank-input] [--json]');
    process.exit(0);
  }
  console.error(`unknown argument: ${a}`);
  process.exit(2);
}
if (!dir) { console.error('--dir needs a path'); process.exit(2); }

const missed = selfTest();
if (missed.length) {
  console.error('check-reasons: SELF-TEST FAILED. The checker did not catch data it is built to reject:');
  for (const m of missed) console.error('  ' + m);
  console.error('  A checker that cannot fail proves nothing, so this run fails instead of reporting a clean bank.');
  process.exit(1);
}

const files = fs.readdirSync(dir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
if (!files.length) { console.error(`no batch files in ${dir}`); process.exit(2); }

const failures = [];
let items = 0;
let scored = 0;
let withReasons = 0;

for (const f of files) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  } catch (e) {
    failures.push({ file: f, id: '-', rule: 'unreadable', detail: String((e && e.message) || e) });
    continue;
  }
  const list = Array.isArray(data) ? data : (data.items || data.questions || []);
  for (const raw of list) {
    items += 1;
    const r = inspect(raw, f);
    if (r.scored) scored += 1;
    if (r.carrying) withReasons += 1;
    failures.push(...r.failures);
  }
}

const byRule = failures.reduce((acc, x) => { acc[x.rule] = (acc[x.rule] || 0) + 1; return acc; }, {});

if (asJson) {
  console.log(JSON.stringify({ dir, items, scored, withReasons, selfTest: 'passed', failures: failures.length, byRule, sample: failures.slice(0, 20) }, null, 2));
} else {
  console.log(`check-reasons: ${dir}`);
  console.log(`  self-test: the checker rejects all ${SELF_TEST_COUNT} kinds of bad data it is built to catch`);
  console.log(`  items ${items}, scored ${scored}, carrying reasons ${withReasons}`);
  console.log(`  failing ${failures.length}${failures.length ? ` (${Object.entries(byRule).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`);
  failures.slice(0, 20).forEach((x) => console.log(`    ${x.file} ${x.id}: ${x.rule} - ${x.detail}`));
  if (failures.length > 20) console.log(`    ... and ${failures.length - 20} more`);
}
process.exit(failures.length ? 1 : 0);
