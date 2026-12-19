#!/usr/bin/env node
/**
 * cv/sets.json must agree with the cv/req-*.json files in the SAME directory.
 *
 * Why this exists: sets.json is DERIVED at build time from the requirement files in the build tree,
 * and the requirement files on a host are the collector's, carried from main. Whenever the build
 * derives from a copy that has already moved, the index contradicts the file it was derived from, on
 * the host that serves both - and the page then offers a country a set whose size it has just
 * mis-stated. It happened on 18 December (sets.json said 89 for AE while the served file held 106),
 * was fixed by carrying main's cv/req-*.json into the build tree before the build, and came back on
 * 19 December the moment a build was run without that carry step: the mirror served 9 disagreements,
 * eight counts and Lebanon listed with no file beside it.
 *
 * A carry step is only a promise that somebody ran it. This is the check that the promise was kept,
 * and it reads the directory that is about to be SERVED - not the build tree, not main - so it
 * catches whichever input went stale: a skipped carry, a collector push that landed mid-build, or a
 * file that was pruned after the index was written.
 *
 * usage: node scripts/check-cv-index-agrees.mjs [--dir dist]
 *
 * exit 0 every listed set matches its own file
 * exit 1 a listed set disagrees with its file, or names a file the directory does not serve
 * exit 2 the index or the directory could not be read, so nothing could be checked
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};

const DIR = arg('dir', 'dist');
const CV = path.join(DIR, 'cv');
const INDEX = path.join(CV, 'sets.json');

let index;
try {
  index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
} catch (e) {
  console.error(`cv-index-agrees: cannot read ${INDEX}: ${e.message}`);
  process.exit(2);
}
const sets = Array.isArray(index.sets) ? index.sets : null;
if (!sets) {
  console.error(`cv-index-agrees: ${INDEX} carries no sets array`);
  process.exit(2);
}

const listed = new Set();
const bad = [];
let checked = 0;
for (const s of sets) {
  const code = String(s.code || '').toUpperCase();
  const file = s.file || (code ? `req-${code}.json` : '');
  if (!file) {
    bad.push(`${code || '(no code)'}: the index names no file`);
    continue;
  }
  listed.add(file);
  const p = path.join(CV, file);
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    bad.push(`${code}: ${file} is not served beside the index (${e.code || e.message})`);
    continue;
  }
  const actual = typeof doc.postings_with_items === 'number'
    ? doc.postings_with_items
    : (Array.isArray(doc.postings) ? doc.postings.length : null);
  if (actual === null) {
    bad.push(`${code}: ${file} states no postings_with_items and carries no postings array`);
    continue;
  }
  checked += 1;
  if (s.records_with_items !== actual) {
    bad.push(`${code}: the index says ${s.records_with_items}, ${file} holds ${actual}`);
  }
}

if (bad.length) {
  console.error(`cv-index-agrees: ${bad.length} disagreement(s) between ${INDEX} and the files served beside it`);
  for (const b of bad) console.error(`  ${b}`);
  console.error('  the index is derived from the requirement files in the BUILD tree; a disagreement means the build read a copy the host does not serve');
  process.exit(1);
}

/* A requirement file the index does not name is not a failure: pruning is the collector's call and
   the page fetches only what the index names. It is worth printing, because a file nobody lists is
   a file nobody can reach, and that is how a country quietly disappears from the picker. */
const unlisted = fs.readdirSync(CV)
  .filter((f) => /^req-[A-Z]{2}\.json$/.test(f) && !listed.has(f));
console.log(`cv-index-agrees: ${checked} set(s) agree with their own files in ${CV}`);
if (unlisted.length) console.log(`  served but not listed: ${unlisted.join(', ')}`);
