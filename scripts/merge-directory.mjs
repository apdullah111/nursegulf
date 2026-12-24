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
import { writeJson } from './write-guard.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const dir = opt('--dir', 'data/directory');
const bankPath = opt('--bank', 'public/interview/bank.json');
const metaPath = opt('--meta', path.join('scripts', 'route-meta.json'));
const dryRun = args.includes('--dry-run');

/* Two refusals, not one. Everything above the fragment loop refuses before a byte is written, so
   "nothing written" is true there. The roster checks below the loop run after the child has written the
   bank, and on 24 December one of them refused a card it had just written while the message said nothing
   had been: a reader who believed that line would commit a tree that had changed. */
const merged = () => added.length + updated.length > 0;
const stop = (lines, afterWrite = false) => {
  console.error(afterWrite ? 'REFUSED after writing, the tree has changed:' : 'REFUSED, nothing written:');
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

/* The roster is the allowlist, not a file someone remembers to apply. data/roster-final.json names
   the cards that are meant to be served in keep_by_country; a fragment naming any other id is a
   card that came out on purpose, so it is left alone and counted rather than merged back in. The
   other half of the gate matters more: after the merge, a served hospital card outside the
   allowlist is a build failure, so a retired card cannot quietly return the next time this runs. */
const rosterPath = opt('--roster', path.join('data', 'roster-final.json'));
let allow = null;
let rosterDoc = {};
if (fs.existsSync(rosterPath)) {
  try {
    const roster = JSON.parse(fs.readFileSync(rosterPath, 'utf8'));
    rosterDoc = roster;
    const ids = Object.values(roster.keep_by_country || {}).flat().filter(Boolean);
    if (ids.length) allow = new Set(ids);
  } catch (e) { stop([`cannot read the roster at ${rosterPath}: ${e.message}`]); }
}

/* An update is a fragment that says so. Without the declaration a fragment for a card already in
   the bank is skipped, because re-applying an old fragment over a card edited since would undo
   that work. With it, the fragment walks through the same merge guard, which still refuses a
   changed answer without --force and still refuses a lost source. What the declaration buys is
   visibility: the diff is printed field by field before anything is written, every removal has to
   be named by the fragment, and applying the same update twice changes nothing the second time. */
const describeUpdate = (live, next, fragment) => {
  const changed = [];
  const refusals = [];
  const declared = fragment.expected_removals || {};
  const declare = (kind, key) => Array.isArray(declared[kind]) && declared[kind].includes(key);
  for (const field of ['name', 'short', 'city', 'country', 'profile', 'logo', 'hero', 'hiring', 'rank', 'kind', 'caveat', 'caveats']) {
    const a = JSON.stringify(live[field] ?? null);
    const b = JSON.stringify(next[field] ?? null);
    if (a !== b) changed.push(`${field}`);
  }
  const liveItems = new Map((live.items || []).map((i) => [i && i.id, i]));
  const nextItems = new Map((next.items || []).map((i) => [i && i.id, i]));
  for (const [id, it] of liveItems) {
    if (!nextItems.has(id)) {
      if (declare('items', id)) changed.push(`items -${id}`);
      else refusals.push(`item ${id} would be removed and the fragment does not declare it in expected_removals.items`);
    }
  }
  for (const [id, it] of nextItems) {
    if (!liveItems.has(id)) changed.push(`items +${id}`);
    else if (JSON.stringify(liveItems.get(id)) !== JSON.stringify(it)) changed.push(`items ~${id}`);
  }
  const q = (c) => {
    const m = new Map();
    for (const g of c.reported || []) for (const x of g.questions || []) if (x && x.text) m.set(x.text, { answer: x.answer || '', source: x.source || null, group: g.group || g.title || '' });
    return m;
  };
  const lq = q(live);
  const nq = q(next);
  let qAdded = 0, qRemoved = 0, qSourced = 0, qChanged = [];
  for (const [text, rec] of lq) {
    if (!nq.has(text)) {
      qRemoved += 1;
      if (!declare('questions', text)) refusals.push(`question "${String(text).slice(0, 70)}" would be removed and the fragment does not declare it in expected_removals.questions`);
    } else if (nq.get(text).answer !== rec.answer) {
      qChanged.push(String(text).slice(0, 70));
    }
  }
  for (const [text, rec] of nq) {
    if (!lq.has(text)) qAdded += 1;
    else if (!lq.get(text).source && rec.source) qSourced += 1;
  }
  const livePhotos = new Set((live.photos || []).map((p) => p && p.src));
  const nextPhotos = new Set((next.photos || []).map((p) => p && p.src));
  for (const src of livePhotos) if (!nextPhotos.has(src)) {
    if (declare('photos', src)) changed.push(`photos -${src}`);
    else refusals.push(`photograph ${src} would be removed and the fragment does not declare it in expected_removals.photos`);
  }
  for (const src of nextPhotos) if (!livePhotos.has(src)) changed.push(`photos +${src}`);
  if (qAdded) changed.push(`questions +${qAdded}`);
  if (qRemoved) changed.push(`questions -${qRemoved}`);
  if (qSourced) changed.push(`questions sourced +${qSourced}`);
  for (const t of qChanged) changed.push(`answer ~"${t}"`);
  return { changed, refusals, answersChanged: qChanged.length };
};

const added = [];
const skipped = [];
const updated = [];
const unchanged = [];
const retired = [];
for (const file of fragments) {
  const full = path.join(dir, file);
  let fragment;
  try { fragment = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) { stop([`${file} is not valid JSON: ${e.message}`]); }
  const id = fragment && fragment.collection && fragment.collection.id;
  if (!id) stop([`${file} carries no collection.id, so it cannot be matched to a card`]);
  if (allow && !allow.has(id)) { retired.push(id); continue; }
  const isUpdate = fragment.mode === 'update';
  if (present.has(id) && !isUpdate) { skipped.push(id); continue; }
  let force = [];
  if (isUpdate && present.has(id)) {
    const live = (bank.collections || []).find((c) => c && c.id === id);
    const diff = describeUpdate(live, fragment.collection, fragment);
    if (diff.refusals.length) stop(diff.refusals);
    if (!diff.changed.length) {
      console.log(`update ${id}: no change, the fragment is already what the bank holds`);
      unchanged.push(id);
      continue;
    }
    console.log(`update ${id}: ${diff.changed.join(', ')}`);
    if (diff.answersChanged) force = ['--force'];
  }
  try {
    execFileSync(process.execPath, ['scripts/merge-directory-collections.mjs', full, '--bank', bankPath, ...force], { stdio: 'inherit' });
  } catch {
    stop([`${id} did not merge; the reason is above and nothing has been written for it`]);
  }
  if (present.has(id)) updated.push(id); else added.push(id);
  present.add(id);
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

/* The child writes the bank; this process read it before the loop, so every check below would be
   judging a copy that no longer exists. On 24 December that refused a card the same run had just
   written - "roster id with no served card" for a card added seconds earlier - and it made the missing
   check below ask a question the file on disk already answered. Re-read before judging. */
try {
  bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
  const fresh = new Set((bank.collections || []).map((c) => c && c.id).filter(Boolean));
  present.clear();
  for (const id of fresh) present.add(id);
} catch (e) { stop([`cannot re-read the bank at ${bankPath} after the merge: ${e.message}`], true); }

/* The point of the whole exercise: after the merge, every fragment on disk has a record in the
   bank. If one does not, the build stops rather than shipping a card that is packaged and not
   published, which is the state that started this. */
const missing = fragments
  .map((f) => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).collection.id; } catch { return f; }
  })
  .filter((id) => !present.has(id) && !(allow && !allow.has(id)));
if (missing.length) stop(missing.map((id) => `${id} is in ${dir} and has no record in ${bankPath} after the merge`), merged());

if (allow) {
  const outside = (bank.collections || [])
    /* A retired record is not served: src/interview.ts and scripts/routes.mjs both refuse to publish
       it (no card, no page, no sitemap entry), so it cannot be a card outside the allowlist. It stays
       in the bank so the record, its photographs and its galleries survive and the card can come back.
       This is the guard's own subject - the cards that are served - not a hole in it. */
    .filter((c) => c && c.kind === 'hospital' && c.id && !c.retired && !allow.has(c.id))
    .map((c) => c.id);
  if (outside.length) stop([`served hospital card outside the roster allowlist: ${outside.join(', ')}`], merged());
  console.log(`merge-directory: roster allowlist holds ${allow.size} ids; ${retired.length} fragment(s) name retired ids and were left alone${retired.length ? ` (${retired.join(', ')})` : ''}`);
  /* The other direction, which nothing checked until 10 December: a roster id with no served card in
     front of a nurse. Three hospitals sat in the allowlist with nothing on the wall and nobody noticed,
     because the check above only looks for cards outside the list. An id recorded in the roster's own
     retired list is the recorded exception, and it must also have no card; anything else is a drift. */
  const retiredInRoster = new Set((rosterDoc.retired || []).map((r) => r && r.id).filter(Boolean));
  const servedIds = new Set((bank.collections || []).filter((c) => c && c.kind === 'hospital' && c.id && !c.retired).map((c) => c.id));
  const noCard = [...allow].filter((id) => !servedIds.has(id) && !retiredInRoster.has(id));
  if (noCard.length) stop([`roster id with no served card: ${noCard.join(', ')} - put it on the wall or record it in the roster's retired list with a reason`], merged());
  const retiredWithCard = [...allow].filter((id) => servedIds.has(id) && retiredInRoster.has(id));
  if (retiredWithCard.length) stop([`roster records ${retiredWithCard.join(', ')} as retired and the bank still serves a card for it`], merged());

}

if (!dryRun && metaAdded.length) writeJson(metaPath, meta);

console.log(`merge-directory: ${added.length} added${added.length ? ` (${added.join(', ')})` : ''}, ${updated.length} updated${updated.length ? ` (${updated.join(', ')})` : ''}, ${skipped.length} already in the bank, ${unchanged.length} update(s) with no change, bank ${before} -> ${present.size} collections`);
if (metaAdded.length) console.log(`merge-directory: route meta added for ${metaAdded.join(', ')}`);
if (dryRun) console.log('dry run: nothing written');
