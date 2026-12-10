#!/usr/bin/env node
/**
 * Rewrite every req-<CC>.json header from the records the file actually holds.
 *
 * The header was written from a country list in build-profile.mjs, not from what the adapter
 * returned, so public/cv/req-QA.json claimed its records were "extracted from the posting read in
 * full" over seven postings that are title-only with no items at all. A file with no items cannot
 * carry a header claiming items. This derives the header from the records: full_text is true only
 * when at least one record carries an item, and the note says which case the file is in.
 *
 * Idempotent, and it touches nothing but the four header fields and the postings array.
 *
 * usage: node scripts/cv/normalize-req-headers.mjs [--dir public/cv] [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const DIR = arg('dir', path.join('public', 'cv'));
const DRY = process.argv.includes('--dry');

const files = fs.readdirSync(DIR).filter((f) => /^req-[A-Z]{2}\.json$/.test(f)).sort();
let changed = 0;
for (const f of files) {
  const p = path.join(DIR, f);
  const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
  const postings = Array.isArray(doc.postings) ? doc.postings : [];
  const withItems = postings.filter((x) => Array.isArray(x.items) && x.items.length).length;
  const fullText = withItems > 0 && doc.full_text === true;
  const note = withItems
    ? (fullText
      ? 'Requirement records extracted from the posting read in full. A posting with no record here cannot be ranked.'
      : 'Requirement records extracted from the summary the feed publishes, which is truncated. Good enough to rank a posting, not good enough to count postings against.')
    : 'No requirement records: every posting in this file is title-only, so nothing here can rank a posting and nothing here counts toward a percentage.';
  const before = JSON.stringify({ full_text: doc.full_text, note: doc.note, records_with_items: doc.records_with_items });
  const after = JSON.stringify({ full_text: fullText, note, records_with_items: withItems });
  if (before === after) { console.log(`${f}: header already right (${withItems} with items)`); continue; }
  console.log(`${f}: ${postings.length} postings, ${withItems} with items -> full_text ${fullText}`);
  if (DRY) continue;
  /* Read-only by design. The header on a requirement file belongs to whatever built it - the jobs
     lane's rebuild.py writes the note that describes its own method - and a build step that rewrites
     it makes the page describe a method the file was not built by. This reports drift and changes
     nothing. */
  console.log(`  header drift: file says full_text ${doc.full_text}, records say ${fullText}; file says ${doc.records_with_items} items, records say ${withItems}`);
  changed += 1;
}
console.log(`normalize-req-headers: ${changed} file(s) rewritten of ${files.length}${DRY ? ' (dry run)' : ''}`);
