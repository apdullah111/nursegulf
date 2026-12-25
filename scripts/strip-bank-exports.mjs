#!/usr/bin/env node
/**
 * The bank's batch files are the build's input, not the site's output.
 *
 * They hold every item in the bank, and nothing a visitor's page reads: the app loads the bundle
 * in src/generated/bank, and the landing counts come from bank/index.json. Kept tracked in
 * public/bank so the build can read them, and removed from dist here so a guessed
 * /bank/batch-NN.json answers 404 instead of handing out the whole question bank as JSON.
 *
 * The served index loses its files list for the same reason: a list of paths that now 404 is
 * worse than no list. The counts in that index are untouched, because they are what the landing
 * and the picker read.
 *
 * usage: strip-bank-exports.mjs [dist-dir]
 */
import fs from 'node:fs';
import path from 'node:path';

const dist = process.argv[2] || 'dist';
const dir = path.join(dist, 'bank');
if (!fs.existsSync(dir)) {
  console.log(`strip-bank-exports: no ${dir}, nothing to do`);
  process.exit(0);
}

let removed = 0;
for (const f of fs.readdirSync(dir)) {
  if (/^batch-\d+\.json$/.test(f)) {
    fs.rmSync(path.join(dir, f));
    removed++;
  }
}

const idxPath = path.join(dir, 'index.json');
let listed = 0;
if (fs.existsSync(idxPath)) {
  const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
  listed = Array.isArray(idx.files) ? idx.files.length : 0;
  delete idx.files;
  idx.files_note = 'The batch files behind this list are the build\'s input and are not published; the bank size is the counts in this file.';
  fs.writeFileSync(idxPath, JSON.stringify(idx, null, 2) + '\n');
}

const left = fs.readdirSync(dir).filter((f) => /^batch-\d+\.json$/.test(f));
if (left.length) {
  console.error(`strip-bank-exports: FAILED - batch files still in ${dir}: ${left.slice(0, 4).join(', ')}`);
  process.exit(1);
}
if (fs.existsSync(idxPath)) {
  const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
  if (idx.files !== undefined) {
    console.error('strip-bank-exports: FAILED - the served index still carries a files list');
    process.exit(1);
  }
  if (!idx.summary || typeof idx.summary.items !== 'number') {
    console.error('strip-bank-exports: FAILED - the served index lost its summary.items count');
    process.exit(1);
  }
}
console.log(`strip-bank-exports: removed ${removed} batch file(s) from ${dir}, dropped a files list of ${listed} path(s), counts intact`);
