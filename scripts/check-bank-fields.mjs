#!/usr/bin/env node
/**
 * The field-set invariant for the interview bank.
 *
 * The fault this exists for: scripts/merge-directory-collections.mjs replaces a collection outright
 * when a fragment carries an id the bank already holds. A fragment carries only the fields it
 * carries, so a merge can drop finding, notes, listed, items or a whole interview citation block off
 * a live card and nothing in the build notices - the page still renders, it just says less.
 *
 * This compares the field names every collection held at the recorded baseline with what it holds
 * now. Losing a field fails the build and names the collection and the fields. Adding a field,
 * adding a collection, and changing a value are all allowed: this is a shape check, not a content
 * check.
 *
 *   node scripts/check-bank-fields.mjs                 check
 *   node scripts/check-bank-fields.mjs --record        re-record the baseline after a deliberate change
 *   node scripts/check-bank-fields.mjs --bank <path> --base <path>    check some other pair of files
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const bankPath = opt('--bank', 'public/interview/bank.json');
const basePath = opt('--base', 'scripts/bank-fields-baseline.json');
const record = args.includes('--record');

const read = (p, what) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    console.error(`bank-fields: could not read ${what} at ${p}: ${e.message}`);
    process.exit(1);
  }
};

const bank = read(bankPath, 'the bank');
const current = {};
for (const c of bank.collections || []) {
  if (c && typeof c.id === 'string' && c.id) current[c.id] = Object.keys(c).sort();
}

if (record) {
  fs.writeFileSync(basePath, JSON.stringify(current, null, 2) + '\n');
  console.log(`bank-fields: recorded ${Object.keys(current).length} collections to ${basePath}`);
  process.exit(0);
}

if (!fs.existsSync(basePath)) {
  console.error(`bank-fields: no baseline at ${basePath}. Record one with: node scripts/check-bank-fields.mjs --record`);
  process.exit(1);
}
const baseline = read(basePath, 'the baseline');

const lost = [];
for (const [id, fields] of Object.entries(baseline)) {
  if (!current[id]) {
    lost.push(`${id}: the collection is gone from the bank`);
    continue;
  }
  const have = new Set(current[id]);
  const missing = fields.filter((f) => !have.has(f));
  if (missing.length) lost.push(`${id}: lost ${missing.join(', ')}`);
}

if (lost.length) {
  console.error('BANK FIELDS FAILED: a collection lost a field the bank held at the baseline.');
  for (const line of lost) console.error('  ' + line);
  console.error(`  baseline ${basePath}, bank ${bankPath}`);
  console.error('  A merge replaces a collection outright. If the loss is deliberate, re-record with --record and say why in the commit.');
  process.exit(1);
}

const added = Object.keys(current).filter((id) => !baseline[id]);
const gained = Object.keys(current).filter((id) => baseline[id] && current[id].some((f) => !baseline[id].includes(f)));
console.log(`bank-fields: ${Object.keys(baseline).length} baseline collections intact, ${added.length} new, ${gained.length} gained a field, 0 lost`);
