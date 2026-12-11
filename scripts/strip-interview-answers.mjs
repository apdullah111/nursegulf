#!/usr/bin/env node
/**
 * The interview bank's correct option is not part of the published file. The explanations are.
 *
 * The fault this file exists for, written down because it cost a morning and produced four
 * contradictory readings of the same page: the feed and the served HTML disagreed, and the client
 * believed the feed.
 *
 * public/interview/bank.json is the build's input and holds correct, why and judgment on every item.
 * The SSR pass renders the cards from that file, so the served HTML carries the question, the answer
 * and the explanation. Then this step ran over the published copy and deleted all three fields. The
 * browser fetched that stripped copy and React replaced the prerendered card with one that had no
 * explanation - so a signed-out reader was shown the explanation and then had it taken away, and
 * ended up with neither, on the five routes whose collections carry interactive items and no static
 * asked-list. Eleven other routes looked fine only because their questions are a static list that
 * the same client renders from the same stripped feed, so they never had an explanation to lose.
 *
 * What the reader is owed, from the owner's spec of 8 December: reading is open without an account,
 * and reading is the explanation. So why and judgment stay in the published file. correct does not:
 * that is what test mode grades against, and its absence from the feed is the feature - the client
 * asks the account database for it when a reader commits to an answer (src/interview.ts, ng_reveal).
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
/* Only the correct option. why and judgment are read-mode content and are published. */
const ANSWER_FIELDS = ['correct'];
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
