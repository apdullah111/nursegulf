#!/usr/bin/env node
/**
 * Every image file the site serves must have a ledger row naming where it came from.
 *
 * The fault this exists for: the bank carries a photograph's local path and a text credit, and the
 * credits ledger carries an external source URL, and nothing joins them. So a photograph that has
 * to come out of the site means going back through the harvest records to find its source, which is
 * the search nobody wants to be doing with a deadline on them.
 *
 * It runs against the served tree, not the source tree, because every fault this morning was a
 * difference between the two: the thing in the repository and the thing in the page.
 *
 * A row satisfies a file when the row's `asset` names the file's base path - the widest variant, so
 * photos/x.webp rather than photos/x-320.webp - and its source_url is a real URL. Pulling one
 * photograph is then an edit to a named file and its variants go with it, rather than three files
 * left behind wearing the same name.
 *
 * It fails with the list, never with a count, and it does not exempt anything.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const DIR = opt('--dir', 'dist/interview/photos');
const LEDGER = opt('--ledger', 'public/credits/assets.json');

const fail = (lines) => {
  console.error('REFUSED: images are served with no ledger row naming their source');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

if (!fs.existsSync(DIR)) fail([`there is no served image tree at ${DIR}: build first, or point --dir at one`]);

let ledger;
try { ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8')); } catch (e) { fail([`cannot read the ledger at ${LEDGER}: ${e.message}`]); }

const recorded = new Map();
for (const row of ledger) {
  /* The ledger's own key for the file is `file`; `asset` was this guard's guess at it and matched
     nothing, so every image read as unrecorded. Read both, so an older row still joins. */
  if (!row) continue;
  const key = row.file || row.asset;
  if (!key) continue;
  const asset = String(key).replace(/^\.?\//, '');
  const src = typeof row.source_url === 'string' && /^https?:\/\//i.test(row.source_url.trim()) ? row.source_url.trim() : null;
  if (!recorded.has(asset) || (!recorded.get(asset) && src)) recorded.set(asset, src);
}

/* photos/dar-al-fouad-g8-640.webp -> photos/dar-al-fouad-g8.webp */
const baseOf = (rel) => rel.replace(/-(\d{2,4})\.webp$/i, '.webp');

const files = fs.readdirSync(DIR).filter((f) => /\.(webp|jpe?g|png)$/i.test(f)).sort();
const missing = [];
const bases = new Set();
for (const f of files) {
  const rel = path.posix.join('photos', f);
  const base = baseOf(rel);
  bases.add(base);
  if (!recorded.get(base)) missing.push(base);
}
const unique = [...new Set(missing)].sort();

if (unique.length) {
  const lines = unique.map((base) => {
    const variants = files.filter((f) => baseOf(path.posix.join('photos', f)) === base).length;
    const row = ledger.find((r) => r && String(r.file || r.asset || '').replace(/^\.?\//, '') === base);
    return row
      ? `${base} has a ledger row with no source URL (${variants} file${variants === 1 ? '' : 's'} served)`
      : `${base} has no ledger row at all (${variants} file${variants === 1 ? '' : 's'} served)`;
  });
  fail([...lines, `${unique.length} of ${bases.size} images served with no source behind them`]);
}

console.log(`check-image-ledger: ${bases.size} images served, every one with a ledger row naming its source`);
