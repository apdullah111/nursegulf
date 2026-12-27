#!/usr/bin/env node
/* A new item may not enter the bank until someone has read its why against the options it marks correct.
 *
 * The check itself is clinical: it asks whether the item's `why` argues for the option the key
 * marks, which is the class myf-08 belonged to - a key pointing at one option while the why
 * argued for another. No script can decide that, and the one screen that tried was wrong about
 * twelve of the thirteen items it flagged, so this gate does not pretend to judge it.
 *
 * What a gate can do is refuse to let the count of unchecked items grow. This one reads a ledger,
 * docs/why-key-ledger.json, which carries:
 *
 *   baseline_ids   every item that was in the bank when the rule took effect. Grandfathered.
 *   checked        id -> {at, by, verdict}. An item added after the freeze must appear here.
 *
 * An id in neither list fails the build. So the population that entered without the check is
 * zero from the freeze date, and it stays zero without anyone having to remember.
 *
 * The directory is read as a listing, not as a pattern. Every check in this repo, and the bank build
 * itself, walks bank-input with batch-*.json, so a file dropped under any other name is a file
 * nothing reads: an item could enter the bank with no check at all and this gate would still report
 * a clean count. So a name it does not recognise fails here, named, rather than passing unseen.
 *
 * Verdicts: "argues" means the why argues for the options the item marks correct; "question" means it did not, and
 * the item went to the clinical reviewer instead of being changed. A "question" entry is a
 * recorded state, not a pass, and it is deliberately allowed here because the alternative - a
 *
 * The rule first read "the keyed option", singular, when only four-option single-key items were
 * in scope. Sata, highlight and case_study items key a set, so it now reads "the options the item
 * marks correct". For a single-key item the two are the same requirement: nothing about which
 * entries are required has changed.
 * writer who changes a key to make the record tidy - is the worse failure.
 *
 * usage: check-why-key-ledger.mjs [bank-dir] [ledger-path]
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, batchNames } from './bank-dir.mjs';

const dir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : BANK_INPUT;
const ledgerPath = process.argv[3] || 'docs/why-key-ledger.json';

const present = fs.readdirSync(dir).sort();
const recognised = new Set(batchNames(dir));
const strays = present.filter((f) => !recognised.has(f));
if (strays.length) {
  console.error(`check-why-key-ledger: FAIL - ${strays.length} file(s) in ${dir} that no check reads:`);
  for (const s of strays) console.error('  ' + s);
  console.error('Every file in the bank input must be named batch-<name>.json, because that is the pattern');
  console.error('the bank build and every other check walk. Rename it to batch-*.json so it is read and');
  console.error(`checked, or move it out of ${dir}. An item in a file nothing reads is an item no gate saw.`);
  process.exit(1);
}

if (!fs.existsSync(ledgerPath)) {
  console.error(`check-why-key-ledger: no ledger at ${ledgerPath}. Without it every item looks unchecked.`);
  process.exit(1);
}
const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
const baseline = new Set(ledger.baseline_ids || []);
const checked = ledger.checked || {};

let total = 0;
const unchecked = [];
for (const f of batchNames(dir)) {
  const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const items = Array.isArray(doc) ? doc : doc.items || [];
  for (const it of items) {
    if (!it || !it.id) continue;
    total += 1;
    if (baseline.has(it.id) || checked[it.id]) continue;
    unchecked.push(`${f} ${it.id}`);
  }
}

const asked = Object.entries(checked).filter(([, v]) => v && v.verdict === 'question').length;
console.log(`check-why-key-ledger: ${total} items, ${baseline.size} in the frozen baseline, ${Object.keys(checked).length} checked under the rule (${asked} of them recorded as questions)`);
if (unchecked.length) {
  console.error(`FAIL: ${unchecked.length} item(s) entered the bank without the why-argues-for-the-key check:`);
  for (const u of unchecked.slice(0, 40)) console.error('  ' + u);
  if (unchecked.length > 40) console.error(`  ... and ${unchecked.length - 40} more`);
  console.error('Read each item\'s why against the options it marks correct, then record it in docs/why-key-ledger.json as');
  console.error('{at, by, verdict: "argues" | "question"}. If the why does not settle the key, the item goes to the');
  console.error('clinical reviewer as a question - it is not fixed by moving the key.');
  process.exit(1);
}
console.log('OK: every item is either in the frozen baseline or recorded as checked.');
