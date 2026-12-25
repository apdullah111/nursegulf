#!/usr/bin/env node
// Merge the hospital batches in this folder into the NurseGulf site tree.
// Run from the repo root:  node batch-2/merge.mjs
//
// What it does, in order:
//   1. checks that every image the batches point at exists in this folder (nothing is written if not)
//   2. merges the credit rows into public/credits/assets.json, keyed by collection + kind + image_url
//   3. merges every collection in data/*.json into public/interview/bank.json, keyed by id
//      (replace an object with that id in place, append the ones that are new, touch nothing else)
//   4. copies the photographs and logos into public/interview/photos and public/interview/logos
//   5. prints what it did, then exits non-zero if any id is missing afterwards or if any file a card
//      points at is not on disk

import { readFileSync, writeFileSync, copyFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = process.cwd();

const BANK = join(repo, 'public/interview/bank.json');
const PHOTOS_OUT = join(repo, 'public/interview/photos');
const LOGOS_OUT = join(repo, 'public/interview/logos');
const CREDITS = join(repo, 'public/credits/assets.json');

const DATA_DIR = join(here, 'data');
const PHOTOS_IN = join(here, 'photos');
const LOGOS_IN = join(here, 'logos');
const CREDITS_IN = join(here, 'credits.json');

const problems = [];
const note = (m) => console.log(m);

function readJson(p, fallback) {
  if (!existsSync(p)) {
    if (fallback !== undefined) return fallback;
    problems.push(`missing file: ${p}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    problems.push(`unreadable JSON: ${p} (${e.message})`);
    return null;
  }
}
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n', 'utf8');

// ---------- 0. load the batch data ----------
if (!existsSync(DATA_DIR)) {
  console.error(`no data folder at ${DATA_DIR}`);
  process.exit(1);
}
const incoming = [];
for (const f of readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')).sort()) {
  const doc = readJson(join(DATA_DIR, f));
  if (!doc) continue;
  const list = doc.collections ?? doc;
  if (!Array.isArray(list)) { problems.push(`${f} has no collections array`); continue; }
  for (const obj of list) incoming.push(obj);
}
if (problems.length) {
  console.error('FAILED before writing anything');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

// ---------- 1. pre-flight: every referenced image must be in this folder ----------
for (const obj of incoming) {
  for (const rel of [obj.photo, obj.logo, obj.interior, ...(obj.photos ?? []).map((p) => p.src)]) {
    if (!rel) continue;
    const src = rel.startsWith('photos/') ? join(PHOTOS_IN, basename(rel))
      : rel.startsWith('logos/') ? join(LOGOS_IN, basename(rel))
      : null;
    if (!src) problems.push(`${obj.id}: unexpected image path ${rel}`);
    else if (!existsSync(src)) problems.push(`${obj.id}: ${rel} is missing from the batch folder`);
  }
}
if (problems.length) {
  console.error('FAILED before writing anything');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

// ---------- 2. credits (written before the bank) ----------
const creditRows = readJson(CREDITS_IN, []);
const credits = readJson(CREDITS, []);
if (Array.isArray(creditRows) && Array.isArray(credits)) {
  const key = (r) => `${r.collection}|${r.kind}|${r.image_url ?? ''}`;
  const index = new Map(credits.map((r, i) => [key(r), i]));
  for (const row of creditRows) {
    const k = key(row);
    if (index.has(k)) credits[index.get(k)] = row;
    else { index.set(k, credits.length); credits.push(row); }
  }
  writeJson(CREDITS, credits);
  note(`credits: ${creditRows.length} rows in the batch, ${credits.length} rows in the file after`);
} else if (Array.isArray(creditRows) && creditRows.length) {
  problems.push(`${CREDITS} is not an array of credit rows`);
}
if (problems.length) {
  console.error('\nFAILED before writing the bank');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

// ---------- 3. collections ----------
const bank = readJson(BANK);
if (!bank || !Array.isArray(bank.collections)) {
  console.error(`FAILED: ${BANK} has no collections array`);
  process.exit(1);
}
const before = bank.collections.length;
const added = [];
const replaced = [];
const byId = new Map(bank.collections.map((c, i) => [c.id, i]));
for (const obj of incoming) {
  if (byId.has(obj.id)) {
    bank.collections[byId.get(obj.id)] = obj;
    replaced.push(obj.id);
  } else {
    byId.set(obj.id, bank.collections.length);
    bank.collections.push(obj);
    added.push(obj.id);
  }
}
writeJson(BANK, bank);
note(`collections: ${before} before, ${bank.collections.length} after`);
note(`  added:    ${added.length ? added.join(', ') : 'none'}`);
note(`  replaced: ${replaced.length ? replaced.join(', ') : 'none'}`);

// ---------- 4. images ----------
for (const dir of [PHOTOS_OUT, LOGOS_OUT]) if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
function copyAll(from, to) {
  if (!existsSync(from)) return 0;
  let n = 0;
  for (const f of readdirSync(from)) {
    if (f.startsWith('.')) continue;
    copyFileSync(join(from, f), join(to, f));
    n += 1;
  }
  return n;
}
const photosCopied = copyAll(PHOTOS_IN, PHOTOS_OUT);
const logosCopied = copyAll(LOGOS_IN, LOGOS_OUT);
note(`images: ${photosCopied} photographs and ${logosCopied} logos copied`);

// ---------- 5. verify ----------
let claimed = 0;
for (const obj of incoming) {
  for (const rel of [obj.photo, obj.logo, obj.interior, ...(obj.photos ?? []).map((p) => p.src)]) {
    if (!rel) continue;
    const out = rel.startsWith('photos/') ? join(PHOTOS_OUT, basename(rel))
      : rel.startsWith('logos/') ? join(LOGOS_OUT, basename(rel))
      : null;
    if (!out) continue;
    claimed += 1;
    if (!existsSync(out)) problems.push(`${obj.id}: ${rel} was not installed at ${out}`);
  }
}
note(`images referenced by the batch: ${claimed}, all present: ${problems.length === 0}`);

const final = readJson(BANK);
const finalIds = new Set((final?.collections ?? []).map((c) => c.id));
for (const obj of incoming) if (!finalIds.has(obj.id)) problems.push(`${obj.id} is missing from ${BANK} after the merge`);

if (problems.length) {
  console.error('\nFAILED');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
note(`\nOK: ${incoming.length} ids present, every referenced image on disk`);
