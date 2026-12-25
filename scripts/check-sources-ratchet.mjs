#!/usr/bin/env node
/**
 * The unsourced ratchet.
 *
 * The bank's credibility is that its questions are real, and an item that reports a fact with no
 * source is the one defect no other check sees: check-licences fails a sourced item with no licence
 * but never an item with no source, and source-line-test asserts that a declared source renders,
 * which is silent about an item that declares none. An unsourced item therefore builds green.
 *
 * A hard refusal would fail most of the bank today and block every deploy, so this is a ratchet and
 * not a wall. `scripts/unsourced-manifest.json` lists every item id that is unsourced as of the day
 * it was generated. Two ways to fail, and they are the two directions the ratchet has to hold:
 *
 *   1. an item that is not in the manifest and carries no source  - a new hole
 *   2. a manifest id that now carries a source                    - a stale manifest
 *
 * An item may leave the manifest by gaining a source. Nothing may enter it: adding an id is a
 * deliberate edit to the manifest with a date and a reason, which is the review this exists to
 * force. Regenerating the manifest is `--write`, and it is never part of a build.
 *
 *
 * STANDING RULE for any lane that touches this bank: a batch that gives an item a source must
 * remove that id from scripts/unsourced-manifest.json in the same patch. The check fails on the
 * stale direction as well as the new-hole direction, so a backfilled item left in the manifest
 * fails the build rather than leaving the manifest quietly wrong.
 *   node scripts/check-sources-ratchet.mjs            check (what build:site runs)
 *   node scripts/check-sources-ratchet.mjs --write    re-record the manifest after a decision
 *   node scripts/check-sources-ratchet.mjs --bank DIR --manifest FILE   check some other pair
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};

const bankDir = arg('bank', path.join(process.cwd(), BANK_INPUT));
const manifestPath = arg('manifest', path.join(process.cwd(), 'scripts/unsourced-manifest.json'));
const write = process.argv.includes('--write');

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/* Sourced means a plain object carrying either a title or a licence, the two fields that make a
   citation a citation. A field of the wrong kind - the interview bank once held an array of the
   set's own question tuples - is not a source, which is why this asks what the field holds rather
   than whether it is there. */
const isSourced = (item) => {
  const s = item && item.source;
  if (!isPlainObject(s)) return Array.isArray(item && item.sources) && item.sources.some(isPlainObject);
  return [s.title, s.licence].some((v) => typeof v === 'string' && v.trim().length > 0);
};

const index = JSON.parse(fs.readFileSync(path.join(BANK_SERVED, 'index.json'), 'utf8'));
const files = batchNames(bankDir);

const unsourced = [];
const sourced = [];
const seen = new Set();
for (const f of files) {
  const doc = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
  for (const item of doc.items || []) {
    if (item.id) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    (isSourced(item) ? sourced : unsourced).push(item.id || '(no id)');
  }
}

if (write) {
  const out = {
    note: 'Item ids that carry no source. An item may leave this list by gaining one; nothing may be added without a dated decision.',
    generated: new Date().toISOString().slice(0, 10),
    count: unsourced.length,
    items: unsourced.sort(),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(out, null, 2) + '\n');
  console.log(`sources ratchet: wrote ${unsourced.length} unsourced id(s) to ${manifestPath}`);
  process.exit(0);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const known = new Set(manifest.items || []);
const failures = [];

for (const id of unsourced) if (!known.has(id)) failures.push(`${id}: no source, and not in the manifest - an item may not enter the unsourced list`);
for (const id of sourced) if (known.has(id)) failures.push(`${id}: carries a source but is still in the manifest - remove it so the manifest cannot stay stale`);

console.log(`sources ratchet: ${seen.size} item(s), ${sourced.length} sourced, ${unsourced.length} unsourced, manifest holds ${known.size}`);
if (failures.length) {
  console.log(`sources ratchet: ${failures.length} failure(s)`);
  for (const f of failures.slice(0, 40)) console.log(`  ${f}`);
  if (failures.length > 40) console.log(`  ... and ${failures.length - 40} more`);
  process.exit(1);
}
console.log('OK: no item entered the unsourced list and no manifest id has gone stale.');
