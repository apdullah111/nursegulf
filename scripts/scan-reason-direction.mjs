#!/usr/bin/env node
/*
 * scan-reason-direction.mjs - an index, not a finding.
 *
 * Looks for the two directions of the same defect:
 *   A  a wrong option whose own reason argues for it
 *   B  the correct-answer explanation arguing against a keyed option
 *
 * It prints candidates and exits 0; it exits 1 only if its own self-test fails,
 * because an instrument that cannot find a known defect has not earned the right
 * to report that it found none.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const AFFIRM = /\b(fits?|fits? the plan|is correct|is appropriate|is right|is recommended|is indicated|is expected|is a good|belongs|is the safest|is preferred)\b/i;
const NEGATE_BROAD = /\b(does not|do not|is not|are not|should not|cannot|will not|never|not)\b/i;
const NEGATE = /\b(not (the )?(right|correct|appropriate|recommended|indicated|expected)|does not fit|do not fit|is wrong|are wrong|should not be (done|used|given|chosen)|is not (right|correct|appropriate|recommended|indicated|expected|the answer))\b/i;
const STOP = new Set(('the a an and or of to in on for with his her their he she it is are was were that this these those be been being as at by from not no do does did will would can could should if then than so but which who whom what when where how you your i my me our we they them').split(' '));

const stem = (w) => w.slice(0, 5);
const content = (s) => (s.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)).map(stem);
const shared = (a, b) => {
  const bs = new Set(content(b));
  return content(a).filter((w) => bs.has(w)).length;
};

function scanItem(item) {
  const out = [];
  const opts = item.options || [];
  const keyed = new Set([item.correct_index, ...(item.correct_indices || [])].filter((i) => Number.isInteger(i)));
  const wrong = item.explanations_wrong || {};
  for (const [k, text] of Object.entries(wrong)) {
    const i = Number(k);
    if (keyed.has(i) || typeof text !== 'string') continue;
    const opt = opts[i];
    if (typeof opt !== 'string') continue;
    const hitA = text.split(/(?<=[.!?])\s+/).find((sn) => AFFIRM.test(sn) && !NEGATE_BROAD.test(sn) && shared(sn, opt) >= 1);
    if (hitA) out.push({ dir: 'A', option: i, text: hitA.trim() });
  }
  const expl = item.explanation_correct || '';
  if (expl) {
    const sentences = expl.split(/(?<=[.!?])\s+/);
    for (const i of keyed) {
      const opt = opts[i];
      if (typeof opt !== 'string') continue;
      const hit = sentences.find((sn) => NEGATE.test(sn) && shared(sn, opt) >= 2);
      if (hit) out.push({ dir: 'B', option: i, text: hit.trim().slice(0, 200) });
    }
  }
  return out;
}

function selfTest() {
  const cases = [
    { name: 'A: 1539 porridge', item: {
      options: ['x', 'y', 'He eats porridge most mornings'],
      correct_indices: [0, 1],
      explanations_wrong: { 2: 'Porridge is a high fibre choice and fits the plan rather than working against it.' },
    }, want: 'A' },
    { name: 'A: drainage expected', item: {
      options: ['x', 'Moderate drainage in the first hour is a complication to report'],
      correct_indices: [0],
      explanations_wrong: { 1: 'Moderate drainage in the first hour after insertion is expected.' },
    }, want: 'A' },
    { name: 'B: 0750 pressure on a cut', item: {
      options: ['I will take a double dose if I miss one', 'I will press on a cut until it stops bleeding'],
      correct_indices: [0, 1],
      explanation_correct: 'A double dose causes over-anticoagulation. Pressing hard on a cut is not the right response to bleeding on warfarin.',
    }, want: 'B' },
  ];
  let failed = 0;
  for (const c of cases) {
    const got = scanItem(c.item).map((h) => h.dir);
    if (!got.includes(c.want)) { console.error(`SELF-TEST FAILED: ${c.name} - expected ${c.want}, got [${got}]`); failed++; }
  }
  if (failed) { console.error(`reason-direction: self-test ${cases.length - failed}/${cases.length}`); process.exit(1); }
  console.error(`reason-direction: self-test ${cases.length}/${cases.length}`);
}

const dir = process.argv[2] || BANK_INPUT;
selfTest();
const hits = [];
for (const f of fs.readdirSync(dir).filter((n) => /^batch-.*\.json$/.test(n)).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const item of d.items || []) {
    for (const h of scanItem(item)) hits.push({ id: item.id, type: item.item_type, file: f, ...h });
  }
}
const a = hits.filter((h) => h.dir === 'A').length, b = hits.filter((h) => h.dir === 'B').length;
console.log(`reason-direction: ${hits.length} candidate(s) - A ${a}, B ${b}`);
for (const h of hits) console.log(`  ${h.dir} ${h.id} (${h.type}) option ${h.option}: ${h.text.replace(/\s+/g, ' ').slice(0, 150)}`);
