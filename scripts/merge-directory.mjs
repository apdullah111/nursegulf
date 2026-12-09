#!/usr/bin/env node
/**
 * Applies every directory fragment on disk to the bank, before the site build.
 *
 * The fault this exists for: a card travelled as data/directory/<id>.json, and whether it reached
 * the bank depended on a person remembering to run the merge. Two cards were live because a bundle
 * had been applied by hand, and ten were packages, and from the outside the two looked the same.
 * A fragment in the repo is now applied by the build, so "packaged but unpublished" cannot happen
 * quietly.
 *
 *   node scripts/merge-directory.mjs [--dir data/directory] [--bank <path>] [--dry-run]
 *
 * A fragment whose id is already in the bank is skipped, not re-applied: the merge script replaces
 * by id, so re-applying an old fragment over a card that has since been edited in the bank would
 * undo that work. Skipping is the idempotent choice, and a second run is a no-op.
 *
 * Everything else goes through scripts/merge-directory-collections.mjs, so the two doors into the
 * bank are one door and cannot disagree about what a card needs to publish.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const dir = opt('--dir', 'data/directory');
const bankPath = opt('--bank', 'public/interview/bank.json');
const metaPath = opt('--meta', path.join('scripts', 'route-meta.json'));
const dryRun = args.includes('--dry-run');

const stop = (lines) => {
  console.error('REFUSED, nothing written:');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

if (!fs.existsSync(dir)) {
  console.log(`merge-directory: no ${dir}, nothing to merge`);
  process.exit(0);
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
const fragments = files.filter((f) => !f.endsWith('.route-meta.json'));
const metaFiles = files.filter((f) => f.endsWith('.route-meta.json'));

if (!fragments.length && !metaFiles.length) {
  console.log(`merge-directory: ${dir} holds no fragments`);
  process.exit(0);
}

let bank;
try { bank = JSON.parse(fs.readFileSync(bankPath, 'utf8')); } catch (e) { stop([`cannot read the bank at ${bankPath}: ${e.message}`]); }
const present = new Set((bank.collections || []).map((c) => c && c.id).filter(Boolean));
const before = present.size;

const added = [];
const skipped = [];
for (const file of fragments) {
  const full = path.join(dir, file);
  let fragment;
  try { fragment = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) { stop([`${file} is not valid JSON: ${e.message}`]); }
  const id = fragment && fragment.collection && fragment.collection.id;
  if (!id) stop([`${file} carries no collection.id, so it cannot be matched to a card`]);
  if (present.has(id)) { skipped.push(id); continue; }
  try {
    execFileSync(process.execPath, ['scripts/merge-directory-collections.mjs', full, '--bank', bankPath], { stdio: 'inherit' });
  } catch {
    stop([`${id} did not merge; the reason is above and nothing has been written for it`]);
  }
  present.add(id);
  added.push(id);
}

/* Route meta travels with the card: a fragment's title and description are what the page is
   indexed by, and a card that publishes without them fails the prerender rather than shipping
   untitled. Keyed by the same "interview/<id>" the route table uses. */
let meta = {};
try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch (e) { stop([`cannot read ${metaPath}: ${e.message}`]); }
const metaAdded = [];
for (const file of metaFiles) {
  const full = path.join(dir, file);
  let row;
  try { row = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) { stop([`${file} is not valid JSON: ${e.message}`]); }
  if (!row || !row.key || !row.title) stop([`${file} carries no key or no title`]);
  if (meta[row.key]) continue;
  meta[row.key] = { title: row.title, ...(row.desc ? { desc: row.desc } : {}) };
  metaAdded.push(row.key);
}

/* The point of the whole exercise: after the merge, every fragment on disk has a record in the
   bank. If one does not, the build stops rather than shipping a card that is packaged and not
   published, which is the state that started this. */
const missing = fragments
  .map((f) => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).collection.id; } catch { return f; }
  })
  .filter((id) => !present.has(id));
if (missing.length) stop(missing.map((id) => `${id} is in ${dir} and has no record in ${bankPath} after the merge`));

if (!dryRun && metaAdded.length) fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');

console.log(`merge-directory: ${added.length} merged${added.length ? ` (${added.join(', ')})` : ''}, ${skipped.length} already in the bank, bank ${before} -> ${present.size} collections`);
if (metaAdded.length) console.log(`merge-directory: route meta added for ${metaAdded.join(', ')}`);
if (dryRun) console.log('dry run: nothing written');
