#!/usr/bin/env node
/**
 * Write the list of countries that actually have a requirement set: cv/sets.json.
 *
 * The page must not learn which countries have a set by asking for cv/req-<CC>.json and seeing
 * what comes back. A speculative request turns whatever a CDN is still holding into an answer on
 * screen - the pruned req-QA.json kept answering 200 from the edge, so a page that probed would
 * have shown Qatar a requirement set built from a file that no longer exists. The list is derived
 * here, from the files that are in the tree at build time, and the page fetches only what it names.
 *
 * usage: node scripts/cv/index-requirement-sets.mjs [--dir public/cv] [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const DIR = arg('dir', path.join('public', 'cv'));
const DRY = process.argv.includes('--dry');

const sets = [];
for (const f of fs.readdirSync(DIR).filter((x) => /^req-[A-Z]{2}\.json$/.test(x)).sort()) {
  const code = f.slice(4, 6);
  let doc = {};
  try { doc = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { /* a file that cannot be read is not a set */ }
  sets.push({
    code,
    file: f,
    full_text: doc.full_text === true,
    /* The field the requirement files actually carry is postings_with_items. This read
       records_with_items, which no file has ever written, so every country reported 0 and the
       page could not say how much of a set was rankable. Fall back to counting the postings when
       the header is absent, and refuse a file that carries neither rather than reporting 0: a zero
       that means "we did not look" is worse than no number at all. */
    records_with_items: (() => {
      const header = doc.postings_with_items ?? doc.records_with_items;
      if (typeof header === 'number') return header;
      if (Array.isArray(doc.postings)) {
        return doc.postings.filter((x) => Array.isArray(x.items) && x.items.length).length;
      }
      throw new Error(`${f} carries neither postings_with_items nor postings; refusing to report 0`);
    })(),
  });
}

const out = {
  built_at: new Date().toISOString(),
  note: 'Countries with a requirement set in cv/. A country not listed here has postings and no set, and the page says so without asking for a file.',
  sets,
};
const target = path.join(DIR, 'sets.json');
console.log(`requirement sets: ${sets.map((s) => s.code).join(', ') || 'none'}`);
if (!DRY) fs.writeFileSync(target, JSON.stringify(out, null, 1));
