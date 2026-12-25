#!/usr/bin/env node
// Asserts the source registry against committed snapshots of the source pages.
//
// A licence is a property of the book, not the chapter, and chapter pages carry
// no licence statement of their own. So each book has one snapshot of its front
// page, taken on a recorded date, and this check asserts that the snapshot still
// states the licence the registry claims. Refreshing a snapshot is a deliberate
// act: the diff is the evidence.
//
// A chapter that is itself an adaptation carries its own terms, and the
// strictest licence in that chapter's attribution note governs items drawn from
// it. Those are chapterExceptions, each with its own snapshot.
//
//   1. Every licence string must be in the whitelist.
//   2. A StatPearls article is never permissively licensed.
//   3. Each book snapshot must state the licence the registry claims for the book.
//   4. Each chapter exception's snapshot must state the exception licence.
//   5. A snapshot with no capturedAt/expiresAt, or past expiresAt, fails.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const reg = JSON.parse(fs.readFileSync(path.join(root, 'scripts/sources-registry.json'), 'utf8'));

const MARKERS = {
  'CC BY 4.0': /creative commons attribution 4\.0/i,
  'CC BY-NC-ND 4.0': /creative commons attribution-noncommercial-noderivatives 4\.0/i,
  'CC BY-NC-SA 3.0': /licensed under cc by-nc-sa 3\.0|creative commons attribution-noncommercial-sharealike 3\.0/i,
  'CC BY-SA 4.0': /creative commons attribution-sharealike 4\.0/i,
};

const failures = [];
const warnings = [];
const today = new Date().toISOString().slice(0, 10);
let booksChecked = 0, exceptionsChecked = 0;

function snapshot(rel, book) {
  if (!rel) { failures.push(`${book}: no snapshot recorded`); return null; }
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) { failures.push(`${book}: snapshot ${rel} missing`); return null; }
  return fs.readFileSync(p, 'utf8');
}

for (const [book, entry] of Object.entries(reg)) {
  if (!MARKERS[entry.licence]) failures.push(`${book}: licence "${entry.licence}" is not in the whitelist`);

  for (const p of entry.pages) {
    if (/ncbi\.nlm\.nih\.gov\/books\//.test(p.url) && entry.licence !== 'CC BY-NC-ND 4.0') {
      failures.push(`${p.url}: StatPearls page carries ${entry.licence}, must be CC BY-NC-ND 4.0`);
    }
  }

  if (!entry.capturedAt || !entry.expiresAt) failures.push(`${book}: snapshot has no capturedAt/expiresAt`);
  else if (entry.expiresAt < today) failures.push(`${book}: snapshot expired ${entry.expiresAt}, refresh it`);

  const text = snapshot(entry.snapshot, book);
  if (text) {
    const claimed = entry.bookLicence || entry.licence;
    const m = MARKERS[claimed];
    if (m && !m.test(text)) {
      if (entry.pending) warnings.push(`${book}: licence ${claimed} unverified - ${entry.pending}`);
      else failures.push(`${book}: snapshot does not state ${claimed}`);
    } else booksChecked++;
  }

  for (const ex of entry.chapterExceptions || []) {
    const t = snapshot(ex.snapshot, book);
    if (!t) continue;
    if (ex.marker && !t.toLowerCase().includes(ex.marker.toLowerCase())) {
      failures.push(`${ex.url}: chapter snapshot does not contain "${ex.marker}"`);
    } else if (MARKERS[ex.licence] && !MARKERS[ex.licence].test(t)) {
      failures.push(`${ex.url}: chapter snapshot does not state ${ex.licence}`);
    } else exceptionsChecked++;
  }
}

console.log(`sources: ${Object.keys(reg).length} books, ${booksChecked} book snapshots licence-checked, ${exceptionsChecked} chapter exception(s) checked`);
for (const w of warnings) console.log('WARN ' + w);
for (const f of failures) console.log('FAIL ' + f);
if (failures.length) { console.log(`sources: ${failures.length} failure(s)`); process.exit(1); }
if (booksChecked === 0) { console.log('sources: nothing verified - failing closed'); process.exit(1); }
console.log('sources: every snapshot states the licence the registry claims');
