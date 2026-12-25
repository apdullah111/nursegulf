#!/usr/bin/env node
/**
 * Merges one hospital's directory entry into public/interview/bank.json, and its image rows into
 * public/credits/assets.json.
 *
 * Three agents write the bank at the same time: one owns the Egyptian cards, one owns the
 * questions, one owns the global directory. A whole-file replacement means whoever lands second
 * loses the others' work, so a hospital travels as a fragment and this script puts it in.
 *
 *   node scripts/merge-directory-collections.mjs data/directory/kfshrc.json
 *   node scripts/merge-directory-collections.mjs <fragment> --bank <path> --credits <path> --dry-run
 *
 * The fragment is {"collection": {...}, "credits": [...]}. The collection replaces the one with the
 * same id outright, or is appended when the id is new, so a second run is a no-op rather than a
 * duplicate. Credit rows are matched on collection + image_url and replaced in place, so one image
 * never carries two rows.
 *
 * It refuses, and writes nothing, when: the collection has no id, kind or name; a photograph it
 * names is not on disk under public/interview/; an item id repeats inside the fragment or across
 * the merged bank; an item with options has no correct index inside them; a source is neither
 * absent nor an object with a label; or a credit row that carries an image names no source page.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const fragmentPath = args.find((a) => !a.startsWith('--') && !a.startsWith('-'));
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const bankPath = opt('--bank', 'public/interview/bank.json');
const creditsPath = opt('--credits', 'public/credits/assets.json');
const photoDir = opt('--photos', 'public/interview');
const dryRun = args.includes('--dry-run');

if (!fragmentPath) {
  console.error('usage: node scripts/merge-directory-collections.mjs <fragment.json> [--bank <path>] [--credits <path>] [--dry-run]');
  process.exit(2);
}

const fail = (lines) => {
  console.error('REFUSED, nothing written:');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

let bank, credits, fragment;
try { bank = JSON.parse(fs.readFileSync(bankPath, 'utf8')); } catch (e) { fail([`cannot read the bank at ${bankPath}: ${e.message}`]); }
try { credits = JSON.parse(fs.readFileSync(creditsPath, 'utf8')); } catch (e) { fail([`cannot read the credits record at ${creditsPath}: ${e.message}`]); }
try { fragment = JSON.parse(fs.readFileSync(fragmentPath, 'utf8')); } catch (e) { fail([`cannot read the fragment at ${fragmentPath}: ${e.message}`]); }

const c = fragment && fragment.collection;
if (!c || typeof c !== 'object') fail(['the fragment carries no collection object']);
const problems = [];
if (!c.id || typeof c.id !== 'string') problems.push('collection.id is missing');
if (c.kind !== 'hospital') problems.push(`collection.kind is ${JSON.stringify(c.kind)}, not "hospital"`);
if (!c.name || typeof c.name !== 'string') problems.push('collection.name is missing');
/* A card publishes on its own photograph, or on its own mark when the record declares one. The
   renderer has always known that (heroMode in src/interview.ts); this door did not, and refused
   every mark card the renderer would have drawn. The rule here is the renderer's rule and nothing
   wider: a cover at photos/<id>.webp, or hero:"mark" together with a logo file that is on disk. A
   declared mark with nothing behind it is the empty card the plate exists to avoid, so it fails. */
const declaredMark = c.hero === 'mark';
const hasCover = Array.isArray(c.photos) && c.photos.some((p) => p && p.src === `photos/${c.id}.webp`);
const hasLogo = typeof c.logo === 'string' && c.logo.trim() !== '' && fs.existsSync(path.join(photoDir, c.logo));
if (declaredMark) {
  if (!hasLogo) problems.push(`collection declares hero "mark" but carries no logo on disk, so the card would publish with nothing to show`);
} else if (!hasCover) {
  if (!Array.isArray(c.photos) || !c.photos.length) problems.push('collection.photos is empty and the record declares no mark: a hospital publishes on its own photograph or on its own mark');
  else problems.push(`collection.photos names no cover at photos/${c.id}.webp, so the hospital would not be published`);
}
for (const p of c.photos || []) {
  if (!p || !p.src) { problems.push('a photograph entry has no src'); continue; }
  if (!fs.existsSync(path.join(photoDir, p.src))) problems.push(`${p.src} is named in the collection but is not on disk`);
}
if (!c.profile || typeof c.profile !== 'string' || !c.profile.trim()) problems.push('collection.profile is missing: the card carries a profile line');

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const sourceProblem = (source, where) => {
  if (source === undefined || source === null) return null;
  if (!isPlainObject(source)) return `${where}: source is not an object`;
  if (typeof source.label !== 'string' || !source.label.trim()) return `${where}: source.label is not a non-empty string`;
  if (source.url !== undefined && source.url !== null && (typeof source.url !== 'string' || !source.url.trim())) return `${where}: source.url is neither null nor a non-empty string`;
  return null;
};

const seen = new Set();
for (const col of bank.collections || []) if (col && col.id !== c.id) for (const it of col.items || []) if (it && it.id) seen.add(it.id);
const local = new Set();
for (const it of c.items || []) {
  if (!it || !it.id) { problems.push('an item has no id'); continue; }
  if (local.has(it.id)) problems.push(`item id ${it.id} repeats inside the fragment`);
  if (seen.has(it.id)) problems.push(`item id ${it.id} already exists in another collection`);
  local.add(it.id);
  if (!it.prompt || typeof it.prompt !== 'string') problems.push(`${it.id}: prompt is missing`);
  if (it.options) {
    if (!Array.isArray(it.options) || it.options.length < 2) problems.push(`${it.id}: options is not a list of at least two`);
    else if (typeof it.correct !== 'number' || it.correct < 0 || it.correct >= it.options.length) problems.push(`${it.id}: correct is not an index inside options`);
  } else if (!it.answer || typeof it.answer !== 'string') {
    problems.push(`${it.id}: no options and no answer, so the page would show a question with nothing under it`);
  }
  if (!it.answer && !it.options) problems.push(`${it.id}: no answer`);
  const sp = sourceProblem(it.source, it.id);
  if (sp) problems.push(sp);
}
const hp = sourceProblem(c.hiring && c.hiring.source, `${c.id}/hiring`);
if (hp) problems.push(hp);

for (const [i, r] of (fragment.credits || []).entries()) {
  if (!r || typeof r !== 'object') { problems.push(`credit row ${i} is not an object`); continue; }
  if (r.collection !== c.id) problems.push(`credit row ${i} names collection ${r.collection}, not ${c.id}`);
  if (r.carries_image && (typeof r.source_url !== 'string' || !r.source_url.trim())) problems.push(`credit row ${i} carries an image but names no source_url`);
  if (!r.decision || !String(r.decision).trim()) problems.push(`credit row ${i} has no decision`);
}

if (problems.length) fail(problems);

/* ---- apply ---- */
const at = (bank.collections || []).findIndex((col) => col && col.id === c.id);

/* ---- guard: a fragment must not silently undo work that lives in the bank ---- */
if (at >= 0) {
  const old = bank.collections[at] || {};
  const changed = [];
  for (const f of ['name', 'short', 'city', 'country', 'profile', 'logo', 'hiring', 'photos', 'reported', 'items', 'rank', 'kind']) {
    if (JSON.stringify(old[f] ?? null) !== JSON.stringify(c[f] ?? null)) changed.push(f);
  }
  if (changed.length) console.log(`${c.id}: fields this merge will change: ${changed.join(', ')}`);
  const oldQ = new Map();
  for (const g of old.reported || []) for (const q of g.questions || []) oldQ.set(q.text, q);
  const lostSource = [], changedAnswers = [];
  for (const g of c.reported || []) for (const q of g.questions || []) {
    const o = oldQ.get(q.text);
    if (!o) continue;
    if (o.source && !q.source) lostSource.push(`the merge would delete the source object on "${String(q.text).slice(0, 70)}"`);
    if ((o.answer || '') !== (q.answer || '')) changedAnswers.push(String(q.text).slice(0, 70));
  }
  if (old.profile && !c.profile) lostSource.push('the merge would delete the collection profile');
  if (lostSource.length) fail(lostSource);
  if (changedAnswers.length) {
    console.log(`${c.id}: answers this merge will change: ${changedAnswers.length}`);
    for (const t of changedAnswers) console.log(`  - ${t}`);
    if (!args.includes('--force')) {
      fail(changedAnswers.map((t) => `answer changed without --force: "${t}"`));
    }
  }
}
const before = at >= 0 ? (bank.collections[at].items || []).length : 0;
if (at >= 0) bank.collections[at] = c;
else bank.collections.push(c);
bank.updated = new Date().toISOString().slice(0, 10);

let added = 0, replaced = 0;
for (const row of fragment.credits || []) {
  const hit = credits.findIndex((r) => r && r.collection === row.collection && row.image_url && r.image_url === row.image_url);
  if (hit >= 0) { credits[hit] = row; replaced += 1; } else { credits.push(row); added += 1; }
}

if (!dryRun) {
  fs.writeFileSync(bankPath, JSON.stringify(bank, null, 2) + '\n');
  fs.writeFileSync(creditsPath, JSON.stringify(credits, null, 2) + '\n');
}

console.log(`${c.id}: ${at >= 0 ? 'replaced' : 'added'} in ${bankPath} (items ${before} -> ${(c.items || []).length}, photos ${(c.photos || []).length}, profile ${c.profile ? 'yes' : 'no'})`);
console.log(`credits: ${added} row(s) added, ${replaced} replaced, ${credits.length} rows in ${creditsPath}`);
console.log(`bank now holds ${bank.collections.length} collections`);
if (dryRun) console.log('dry run: nothing written');
