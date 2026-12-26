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
 *   node scripts/check-bank-fields.mjs --self-test     prove the check can fail
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const bankPath = opt('--bank', 'public/interview/bank.json');
const basePath = opt('--base', 'scripts/bank-fields-baseline.json');
const record = args.includes('--record');

// THE SELF-TEST (main, 26 December 2026). A gate that cannot be made to fail is not a test, so this
// plants each defect the check exists for and requires the check to name it: a collection that lost a
// field, a collection that is gone from the bank, and a control that must pass. It runs the real CLI
// against real files in a temp directory rather than calling a helper, because the failure it has to
// prove is the one a caller sees - the exit code and the sentence.
function selfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-fields-'));
  const base = path.join(dir, 'baseline.json');
  fs.writeFileSync(base, JSON.stringify({ a: ['finding', 'id', 'title'] }, null, 1));
  const write = (name, collections) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, JSON.stringify({ collections }, null, 1));
    return p;
  };
  const run = (bankPath) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--bank', bankPath, '--base', base], { encoding: 'utf8' });
  const cases = [
    ['a lost field fails and names it', write('lost.json', [{ id: 'a', title: 't' }]), 1, 'a: lost finding'],
    ['a collection gone fails and names it', write('gone.json', [{ id: 'b', x: 1 }]), 1, 'a: the collection is gone'],
    ['a gained field and a new collection pass', write('gained.json', [{ id: 'a', finding: 1, title: 't', notes: 2 }, { id: 'b', x: 1 }]), 0, '0 lost'],
  ];
  const bad = [];
  for (const [name, p, wantCode, wantText] of cases) {
    const r = run(p);
    const out = (r.stdout || '') + (r.stderr || '');
    if (r.status !== wantCode) bad.push(`${name}: expected exit ${wantCode}, got ${r.status} - ${out.trim().split('\n')[0]}`);
    else if (!out.includes(wantText)) bad.push(`${name}: expected "${wantText}" in the output, got "${out.trim().split('\n')[0]}"`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  if (bad.length) {
    console.error('bank-fields: SELF-TEST FAILED - the check does not do what it claims');
    for (const b of bad) console.error('  ' + b);
    process.exit(2);
  }
  console.log(`bank-fields: self-test passes - ${cases.length} case(s), a planted field loss, a planted lost collection and a control`);
  process.exit(0);
}
if (args.includes('--self-test')) selfTest();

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
