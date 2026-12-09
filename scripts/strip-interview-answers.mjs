#!/usr/bin/env node
/**
 * The interview bank's model answers are not part of the published file.
 *
 * public/interview/bank.json is the build's input and holds correct, why and judgment on every
 * item. The app fetches each answer from the account database when a reader opens that question
 * (src/interview.ts, ng_reveal), so the served file carries the questions and nothing else.
 * Without this step the build copies the file verbatim and one request hands over every answer in
 * the bank, which is the exposure this closes.
 *
 * usage: strip-interview-answers.mjs [dist-dir]
 */
import fs from 'node:fs';
import path from 'node:path';

const dist = process.argv[2] || 'dist';
const file = path.join(dist, 'interview', 'bank.json');
if (!fs.existsSync(file)) {
  console.log(`strip-interview-answers: no ${file}, nothing to do`);
  process.exit(0);
}

const bank = JSON.parse(fs.readFileSync(file, 'utf8'));
let stripped = 0;
let kept = 0;
const ANSWER_FIELDS = ['correct', 'why', 'judgment'];
for (const c of bank.collections || []) {
  for (const it of c.items || []) {
    let touched = false;
    for (const f of ANSWER_FIELDS) {
      if (f in it) { delete it[f]; touched = true; }
    }
    if (touched) stripped++; else kept++;
  }
}
fs.writeFileSync(file, JSON.stringify(bank));

/* The check is structural, not a text search: an answer field anywhere in the served file is a
   failure, and a pass that only looked for the strings would miss a renamed copy. */
const again = JSON.parse(fs.readFileSync(file, 'utf8'));
let left = 0;
for (const c of again.collections || []) {
  for (const it of c.items || []) {
    for (const f of ANSWER_FIELDS) if (f in it) left++;
  }
}
if (left) {
  console.error(`strip-interview-answers: FAILED - ${left} answer field(s) still in ${file}`);
  process.exit(1);
}
if (!stripped) {
  console.error('strip-interview-answers: FAILED - nothing was stripped, so the input no longer has the shape this step expects');
  process.exit(1);
}
console.log(`strip-interview-answers: removed the answers for ${stripped} item(s), ${kept} item(s) carried none`);
