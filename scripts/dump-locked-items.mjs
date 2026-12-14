#!/usr/bin/env node
// Dump, for every id in scripts/bank-licence-lock.json, the exact object
// scripts/check-bank-licences.mjs hashes, plus the recorded and recomputed hash.
import fs from 'node:fs';
import path from 'node:path';
import { fingerprint } from './check-bank-licences.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const TEXT_FIELDS = ['stem', 'options', 'correct_index', 'correct_indices', 'explanation_correct',
  'explanations_wrong', 'key_point', 'item_type', 'track', 'section', 'topic'];
const SOURCE_FIELDS = ['title', 'url', 'section', 'grounds', 'adaptation', 'licence'];

const lock = JSON.parse(fs.readFileSync('scripts/bank-licence-lock.json', 'utf8'));
const bankDir = BANK_INPUT;
const byId = {};
for (const f of fs.readdirSync(bankDir).filter((n) => /^batch-.*\.json$/.test(n)).sort()) {
  const body = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
  for (const it of body.items || []) byId[it.id] = { item: it, file: f };
}

const out = { note: 'The exact object scripts/check-bank-licences.mjs hashes: TEXT_FIELDS plus a source object of SOURCE_FIELDS, serialised with JSON.stringify and hashed with sha256. Recomputed here from the tree so the licence lane can reproduce every hash.', hashed_fields: { text: TEXT_FIELDS, source: SOURCE_FIELDS }, reviewer: lock.reviewed, items: {} };
let bad = 0;
for (const [id, entry] of Object.entries(lock.items)) {
  const hit = byId[id];
  if (!hit) { out.items[id] = { missing: true, recorded_hash: entry.hash }; bad += 1; continue; }
  const pick = {};
  for (const f of TEXT_FIELDS) if (hit.item[f] !== undefined) pick[f] = hit.item[f];
  const src = {};
  if (hit.item.source) for (const f of SOURCE_FIELDS) if (hit.item.source[f] !== undefined) src[f] = hit.item.source[f];
  pick.source = src;
  const recomputed = fingerprint(hit.item);
  if (recomputed !== entry.hash) bad += 1;
  out.items[id] = { file: hit.file, licence: entry.licence, recorded_hash: entry.hash, recomputed_hash: recomputed, matches: recomputed === entry.hash, hashed_object: pick };
}
out.count = Object.keys(out.items).length;
out.mismatched = bad;
fs.writeFileSync('/downloads/locked-85-dump-20261210.json', JSON.stringify(out, null, 1) + '\n');
console.log(`dumped ${out.count} items, ${bad} mismatch(es)`);
