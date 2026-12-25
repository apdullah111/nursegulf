#!/usr/bin/env node
/**
 * The interview bank that goes into the app bundle carries no answers.
 *
 * public/interview/bank.json is the build's input and holds correct, why and judgment on every
 * item. One screen (Credits) needs the bank's citation sources at build time, and importing the
 * file directly pulled the whole bank, answers included, into the entry chunk: 188 items with
 * correct and why, one request away, which is the same exposure the served JSON file had.
 *
 * This step writes a stripped copy to src/generated/interview-bank.json and the bundle imports
 * that instead. Answers reach the screen from the account database (ng_reveal), as everywhere else.
 *
 * usage: interview-bank-bundle.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join('public', 'interview', 'bank.json');
const OUT = path.join('src', 'generated', 'interview-bank.json');
const ANSWER_FIELDS = ['correct', 'why', 'judgment'];

if (!fs.existsSync(SRC)) {
  console.error(`interview-bank-bundle: FAILED - ${SRC} is missing`);
  process.exit(1);
}

const bank = JSON.parse(fs.readFileSync(SRC, 'utf8'));
let stripped = 0;
for (const c of bank.collections || []) {
  for (const it of c.items || []) {
    let touched = false;
    for (const f of ANSWER_FIELDS) {
      if (f in it) { delete it[f]; touched = true; }
    }
    if (touched) stripped++;
  }
}
if (!stripped) {
  console.error('interview-bank-bundle: FAILED - no item carried an answer, so the input no longer has the shape this step expects');
  process.exit(1);
}

/* Structural check on the copy that will be bundled: an answer field anywhere is a failure. */
for (const c of bank.collections || []) {
  for (const it of c.items || []) {
    for (const f of ANSWER_FIELDS) {
      if (f in it) {
        console.error(`interview-bank-bundle: FAILED - ${f} survived on item ${it.id || '?'}`);
        process.exit(1);
      }
    }
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(bank));
console.log(`interview-bank-bundle: wrote ${OUT} with the answers removed from ${stripped} item(s)`);
