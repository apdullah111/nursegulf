#!/usr/bin/env node
/**
 * The count line on /documents/ names every state a card can be in, so the states have to add up
 * to the total. A line that reads "66 documents, 63 verified, 2 open" with one card unaccounted for
 * says something false, and it said it for a while before anyone added it up.
 *
 * usage: check-documents-states.mjs [manifest.json]
 *        check-documents-states.mjs --self-test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// THE SELF-TEST (main, 26 December 2026). This gate decides the sentence a reader sees on the
// documents page, and nothing established that it would refuse anything. It plants each fault it
// exists for - counts that do not add up, and a state whose count disagrees with the cards - and
// requires the check to name it, by running the real CLI on real files.
if (process.argv.includes('--self-test')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-states-'));
  const write = (name, obj) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, JSON.stringify(obj));
    return p;
  };
  const good = write('good.json', { documents: [{ status: 'verified' }, { status: 'open' }], counts: { verified: 1, open: 1 } });
  const shortCounts = write('short.json', { documents: [{ status: 'verified' }, { status: 'open' }], counts: { verified: 1 } });
  const disagree = write('disagree.json', { documents: [{ status: 'verified' }, { status: 'open' }], counts: { verified: 1, open: 2 } });
  const run = (file) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), file], { encoding: 'utf8' });
  const cases = [
    ['states and counts that add up pass', good, 0, 'add up'],
    ['counts that do not add up fail and say so', shortCounts, 1, 'manifest counts add up to 1, not 2'],
    ['a state whose count disagrees fails and names it', disagree, 1, 'state "open": 1 cards, counts say 2'],
  ];
  const bad = [];
  for (const [name, file, wantCode, wantText] of cases) {
    const r = run(file);
    const out = (r.stdout || '') + (r.stderr || '');
    if (r.status !== wantCode) bad.push(`${name}: expected exit ${wantCode}, got ${r.status} - ${out.trim().split('\n')[0]}`);
    else if (!out.includes(wantText)) bad.push(`${name}: expected "${wantText}" in the output, got "${out.trim().split('\n')[0]}"`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  if (bad.length) {
    console.error('check-documents-states: SELF-TEST FAILED - the check does not do what it claims');
    for (const b of bad) console.error('  ' + b);
    process.exit(2);
  }
  console.log(`check-documents-states: self-test passes - ${cases.length} case(s), two planted disagreements and a control`);
  process.exit(0);
}

const file = process.argv[2] || 'public/documents/manifest.json';
const m = JSON.parse(fs.readFileSync(file, 'utf8'));
const docs = m.documents || [];
const by = {};
for (const d of docs) by[d.status] = (by[d.status] || 0) + 1;
const sum = Object.values(by).reduce((a, b) => a + b, 0);
const declared = m.counts || {};
const declaredSum = Object.values(declared).reduce((a, b) => a + b, 0);
const problems = [];
if (sum !== docs.length) problems.push(`states add up to ${sum}, not ${docs.length}`);
if (declaredSum !== docs.length) problems.push(`manifest counts add up to ${declaredSum}, not ${docs.length}`);
for (const k of new Set([...Object.keys(by), ...Object.keys(declared)])) {
  if ((by[k] || 0) !== (declared[k] || 0)) problems.push(`state "${k}": ${by[k] || 0} cards, counts say ${declared[k] || 0}`);
}
if (problems.length) {
  console.error(`check-documents-states: FAILED - ${problems.join('; ')}`);
  process.exit(1);
}
console.log(`check-documents-states: ${docs.length} documents, states ${JSON.stringify(by)} add up`);
