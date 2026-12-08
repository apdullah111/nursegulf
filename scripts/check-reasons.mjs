#!/usr/bin/env node
/*
 * Every wrong-option reason must belong to the option it is printed under.
 *
 * The defect this exists to make impossible: the review payload's reason array was assigned onto
 * the item positionally, so the block listed options 0, 1, 2 carrying the reasons for options
 * 1, 2, 3 - a correct answer printed as wrong, under another option's reasoning. The mapping is
 * fixed in src/bank.ts, and this check is the thing that tells the bank pipeline when its own
 * half is done: an item whose reasons cannot be matched to its distractors shows no reasons at
 * all rather than a possibly-wrong one.
 *
 * It reads the bank files the site serves, maps them exactly as the app does, and asserts:
 *   1. one reason per distractor, and no reason for the correct option
 *   2. no empty reason text
 *   3. the array in the file is the length of the distractor count, so a rotation that adds or
 *      drops an entry is caught
 *
 * What it cannot see: a rotation that keeps the length. That is the pipeline agent's half, and an
 * item that fails rule 1 or 3 here is one whose mapping nobody should trust.
 *
 * usage: node scripts/check-reasons.mjs [--dir public/bank] [--json]
 * exit 1 on any failing item, 2 on a bad argument.
 */

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let dir = 'public/bank';
let asJson = false;
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--dir') { dir = args[++i]; continue; }
  if (a === '--json') { asJson = true; continue; }
  if (a === '-h' || a === '--help') {
    console.log('usage: node scripts/check-reasons.mjs [--dir public/bank] [--json]');
    process.exit(0);
  }
  console.error(`unknown argument: ${a}`);
  process.exit(2);
}
if (!dir) { console.error('--dir needs a path'); process.exit(2); }

const files = fs.readdirSync(dir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
if (!files.length) { console.error(`no batch files in ${dir}`); process.exit(2); }

const failures = [];
let items = 0;
let mcq = 0;
let withReasons = 0;

for (const f of files) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  } catch (e) {
    failures.push({ file: f, id: '-', rule: 'unreadable', detail: String(e && e.message || e) });
    continue;
  }
  const list = Array.isArray(data) ? data : (data.items || data.questions || []);
  for (const raw of list) {
    items += 1;
    const id = String(raw.id || '?');
    const options = Array.isArray(raw.options) ? raw.options.map(String) : [];
    const correct = Array.isArray(raw.correct_indices) ? raw.correct_indices.map(Number) : [];
    if (Number.isFinite(Number(raw.correct_index)) && !correct.includes(Number(raw.correct_index))) {
      correct.unshift(Number(raw.correct_index));
    }
    const type = String(raw.item_type || 'mcq');
    if (type !== 'mcq' && type !== 'sata') continue;
    mcq += 1;

    const reasons = Array.isArray(raw.explanations_wrong)
      ? raw.explanations_wrong.map((t) => String(t == null ? '' : t).trim())
      : [];
    if (!reasons.length) continue;
    withReasons += 1;

    const distractors = options.map((_, i) => i).filter((i) => !correct.includes(i));
    if (reasons.length !== distractors.length) {
      failures.push({
        file: f, id, rule: 'length',
        detail: `${reasons.length} reason(s) for ${distractors.length} distractor(s) [${distractors.join(',')}]`,
      });
    }
    reasons.forEach((t, k) => {
      if (!t) failures.push({ file: f, id, rule: 'empty', detail: `reason ${k} is empty` });
    });
    // the mapping the app performs, asserted from the other side: every distractor gets exactly
    // one reason and the correct option gets none
    const mapped = {};
    let w = 0;
    options.forEach((_, i) => {
      if (correct.includes(i)) return;
      if (reasons[w]) mapped[i] = reasons[w];
      w += 1;
    });
    Object.keys(mapped).forEach((k) => {
      if (correct.includes(Number(k))) {
        failures.push({ file: f, id, rule: 'correct-has-reason', detail: `option ${Number(k)} is correct and carries a reason` });
      }
    });
    if (Object.keys(mapped).length !== distractors.length) {
      failures.push({
        file: f, id, rule: 'unmapped-distractor',
        detail: `${distractors.length - Object.keys(mapped).length} distractor(s) with no reason`,
      });
    }
  }
}

const byRule = failures.reduce((acc, x) => { acc[x.rule] = (acc[x.rule] || 0) + 1; return acc; }, {});

if (asJson) {
  console.log(JSON.stringify({ dir, items, scored: mcq, withReasons, failures: failures.length, byRule, sample: failures.slice(0, 20) }, null, 2));
} else {
  console.log(`check-reasons: ${dir}`);
  console.log(`  items ${items}, scored ${mcq}, carrying reasons ${withReasons}`);
  console.log(`  failing ${failures.length}${failures.length ? ` (${Object.entries(byRule).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`);
  failures.slice(0, 20).forEach((x) => console.log(`    ${x.file} ${x.id}: ${x.rule} - ${x.detail}`));
  if (failures.length > 20) console.log(`    ... and ${failures.length - 20} more`);
}
process.exit(failures.length ? 1 : 0);
