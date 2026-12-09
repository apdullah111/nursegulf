#!/usr/bin/env node
/**
 * Appends a photograph bundle's frames to a card that is already in the bank.
 *
 *   node scripts/merge-photos.mjs <bundle.json> [--bank public/interview/bank.json] [--dry-run]
 *
 * A bundle is {"collections": [{"id", "photo"?, "photos": [...]}]}. Photograph records are matched
 * on src, so a bundle applied twice is a no-op rather than a duplicate, and a corrected record
 * replaces the old one in place.
 *
 * It refuses, and writes nothing, when: the bundle names a card that is not in the bank (a bundle
 * is an addition to a card, never a way to create one, which is what fragments are for); a record
 * names a file that is not on disk; the merge would drop a photograph that is live on the card; or
 * a bundle names a cover that is not photos/<id>.webp. That last one is the guard against the
 * failure where a suite lounge becomes the hero because it happened to be first in the list: a
 * cover is the record naming the card's own file, and nothing here can promote a gallery frame.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const bundlePath = args.find((a) => !a.startsWith('-'));
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const bankPath = opt('--bank', 'public/interview/bank.json');
const photoDir = opt('--photos', 'public/interview');
const dryRun = args.includes('--dry-run');

if (!bundlePath) {
  console.error('usage: node scripts/merge-photos.mjs <bundle.json> [--bank <path>] [--dry-run]');
  process.exit(2);
}

const fail = (lines) => {
  console.error('REFUSED, nothing written:');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

let bank, bundle;
try { bank = JSON.parse(fs.readFileSync(bankPath, 'utf8')); } catch (e) { fail([`cannot read the bank at ${bankPath}: ${e.message}`]); }
try { bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')); } catch (e) { fail([`cannot read the bundle at ${bundlePath}: ${e.message}`]); }

const collections = Array.isArray(bundle.collections) ? bundle.collections : [];
if (!collections.length) fail(['the bundle carries no collections']);

const drop = new Set(Array.isArray(bundle.drop_fields) ? bundle.drop_fields : []);
const problems = [];
const plan = [];

for (const entry of collections) {
  if (!entry || !entry.id) { problems.push('a bundle entry has no id'); continue; }
  const card = (bank.collections || []).find((c) => c && c.id === entry.id);
  if (!card) { problems.push(`${entry.id}: no record in ${bankPath}. A bundle adds to a card; a fragment is what creates one`); continue; }
  const before = (card.photos || []).map((p) => p && p.src).filter(Boolean);
  const photos = (card.photos || []).slice();
  const incoming = Array.isArray(entry.photos) ? entry.photos : [];
  if (!incoming.length) { problems.push(`${entry.id}: the bundle names no photographs`); continue; }
  for (const rec of incoming) {
    if (!rec || !rec.src) { problems.push(`${entry.id}: a photograph record has no src`); continue; }
    if (!fs.existsSync(path.join(photoDir, rec.src))) { problems.push(`${entry.id}: ${rec.src} is named in the bundle but is not on disk`); continue; }
    const at = photos.findIndex((p) => p && p.src === rec.src);
    if (at >= 0) photos[at] = rec;
    else photos.push(rec);
  }
  const after = photos.map((p) => p && p.src).filter(Boolean);
  const lost = before.filter((src) => !after.includes(src) && !drop.has(src));
  if (lost.length) problems.push(`${entry.id}: the merge would drop ${lost.join(', ')}, which ${lost.length === 1 ? 'is' : 'are'} live on the card`);
  if (entry.photo) {
    if (entry.photo !== `photos/${entry.id}.webp`) problems.push(`${entry.id}: a cover must be photos/${entry.id}.webp, not ${entry.photo}`);
    else if (!after.includes(entry.photo)) problems.push(`${entry.id}: the bundle names ${entry.photo} as the cover but does not carry its record`);
  }
  plan.push({ card, photos, entry, before: before.length, after: after.length });
}

if (problems.length) fail(problems);

for (const step of plan) {
  if (!dryRun) {
    step.card.photos = step.photos;
    if (step.entry.photo) step.card.photo = step.entry.photo;
  }
  console.log(`${step.entry.id}: photographs ${step.before} -> ${step.after}${step.entry.photo ? `, cover ${step.entry.photo}` : ''}`);
}

if (!dryRun) {
  bank.updated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(bankPath, JSON.stringify(bank, null, 2) + '\n');
  const total = (bank.collections || []).reduce((n, c) => n + ((c.photos || []).length), 0);
  console.log(`bank now holds ${bank.collections.length} collections and ${total} photographs`);
} else {
  console.log('dry run: nothing written');
}
