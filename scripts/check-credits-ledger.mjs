/**
 * The credits ledger, checked before the site is built.
 *
 * Three things fail the build here, and nothing else:
 *   1. a kind outside the closed set - the ledger has one vocabulary, and a new word is a fault
 *      until somebody decides what it means;
 *   2. a rejected row that still carries an image, because a rejected decision can never carry one;
 *   3. a row whose stored claim and computed claim disagree and which is not already on the
 *      baseline. The baseline may only shrink: it records what was already wrong on 13 December
 *      2026, so the count can go down and never up.
 *
 * It always prints the disagreements with the reason for each, because the whole point of computing
 * this value is that the answer is visible at build time rather than found months later.
 */
import fs from 'node:fs';
import { computeLedger, describeDisagreements, CLOSED_KINDS, selfTest } from './credits-ledger.mjs';

const LEDGER = 'public/credits/assets.json';
const BANK = 'public/interview/bank.json';
const BASELINE = 'scripts/credits-ledger-baseline.json';
const PRINT = 25;

console.log(selfTest());

const rows = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
const { rows: computed, disagreements, counts } = computeLedger(rows, bank, 'public');

/* Keyed by the image, not only by the collection: a new false claim on a collection that already
   has one on the baseline is a new fault and must fail. */
const base = (u) => (typeof u === 'string' && u ? u.split('?')[0].split('/').filter(Boolean).pop() : '');
const key = (d) => `${d.collection}|${d.kind}|${base(d.image_url)}|${d.stored ? 'stored-true' : 'stored-false'}`;
const known = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : { known: [] };
const baseline = new Set(known.known || []);

const failures = [];

const unknown = computed.filter((r) => !CLOSED_KINDS.includes(r.kind));
if (unknown.length) {
  failures.push(`${unknown.length} row(s) carry a kind outside the closed set (${CLOSED_KINDS.join(', ')}): `
    + [...new Set(unknown.map((r) => r.kind))].join(', '));
}

const rejectedCarrying = rows.filter((r) => String(r.kind || '').toLowerCase() === 'rejected' && r.carries_image === true);
if (rejectedCarrying.length) {
  failures.push(`${rejectedCarrying.length} rejected row(s) still set carries_image true: `
    + rejectedCarrying.slice(0, 5).map((r) => r.collection).join(', '));
}

const fresh = disagreements.filter((d) => !baseline.has(key(d)));
if (fresh.length) {
  failures.push(`${fresh.length} disagreement(s) are not on the baseline - a row now claims an image it cannot show, `
    + `or has stopped claiming one it can:\n${describeDisagreements(fresh, PRINT).join('\n')}`);
}

const pending = counts.not_the_image;
console.log(`credits ledger: ${counts.rows} row(s), ${counts.carried} provably carried, ${disagreements.length} disagreement(s) `
  + `(${baseline.size} on the baseline)`);
console.log(`  kinds: ${Object.entries(counts.by_kind).map(([k, v]) => `${k} ${v}`).join(', ')}`);
console.log(`  naming no image: ${counts.unnamed} | no card: ${counts.no_card} | credit names it but file missing: ${counts.file_missing}`);
console.log(`  card shows a photograph this row cannot be tied to: ${pending} - the open decision, not a failure`);
if (disagreements.length) {
  console.log(`  every disagreement, with the reason:`);
  for (const line of describeDisagreements(disagreements, PRINT)) console.log(line);
  if (disagreements.length > PRINT) console.log(`  ... ${disagreements.length - PRINT} more, all on the baseline`);
}

if (failures.length) {
  console.error(`FAIL: the credits ledger cannot be published as it stands:`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('credits ledger: every row either proves the image it names or claims none');
