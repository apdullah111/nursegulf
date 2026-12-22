/**
 * Writes the per-track and per-section counts into public/bank/index.json.
 *
 * The landing needs four numbers, not a question bank: how many items each track has and how many
 * in each section. Without them the app has to download every batch file to count, which is what
 * made the landing page slow. This runs at build time, over files that are already on disk, so the
 * landing can read one small manifest and fetch a group only when a session starts.
 *
 * It counts the groups the build emits (src/generated/bank/exam-group-N, review-group-N), not the
 * batch files they are bundled from. Those are two different populations, and the label a visitor
 * reads has to describe the one the app can actually serve: a bundle that dropped items would
 * otherwise still print the batch total. Shards are skipped, because a shard re-ships items that
 * already belong to a group.
 *
 * Idempotent: it rewrites the block from the emitted groups every run, so a bank that changes
 * cannot leave stale numbers behind.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'node:child_process';
import { COLLECTION_SPECS, collectionMatches } from '../src/collections.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';
import { writeJson } from './write-guard.mjs';

const dir = 'public/bank';
const genDir = 'src/generated/bank';
const indexPath = path.join(dir, 'index.json');
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));

/* The emitted groups are TypeScript, but only by a wrapper: each is one JSON array of batches.
   Reading them here rather than importing keeps this a plain node script with no build step. */
function emittedGroups() {
  if (!fs.existsSync(genDir)) return null;
  const names = fs.readdirSync(genDir).filter((f) => /^(exam|review)-group-\d+\.ts$/.test(f)).sort();
  if (!names.length) return null;
  const batches = [];
  for (const name of names) {
    const src = fs.readFileSync(path.join(genDir, name), 'utf8');
    /* The array is the only JSON in the file: `const batches: ... = [ ... ];` then an export. */
    const start = src.indexOf('= [');
    const end = src.lastIndexOf('];');
    if (start < 0 || end < start) throw new Error(`${name}: cannot find the emitted batch array`);
    for (const batch of JSON.parse(src.slice(start + 2, end + 1))) {
      batches.push({ file: name, data: batch.data || batch });
    }
  }
  return { batches, files: names.length };
}

function sourceBatches() {
  const files = batchNames();
  return files.map((f) => ({ file: f, data: JSON.parse(fs.readFileSync(path.join(BANK_INPUT, f), 'utf8')) }));
}

/* A manifest may not be written from a source that has not been checked against the batch files.
 *
 * On 22 December 2026 a batch landed whose manifest disagreed with its own batch files: the emitted
 * groups under src/generated/bank had not been rebuilt after the new batch file arrived, this script
 * counted those groups, and it wrote summary.items from 3,368 stale items while the tree held 3,374.
 * Every count guard before it had passed, because each of them ran before this step rewrote the file
 * it guarded. The rule that comes out of that: the writer checks its own source, and refuses rather
 * than writes.
 *
 * The check is the id set, both ways. An id in the batch files and missing from the groups is a group
 * that is behind its input; an id in the groups and not in the batch files is a group that outlived
 * its batch. A disagreement rebuilds the groups once, because that is the fix, and a disagreement
 * that survives the rebuild stops the build with no manifest written.
 */
function idsOf(batchList) {
  const ids = new Set();
  for (const { data } of batchList) for (const raw of data.items || []) if (raw.id) ids.add(raw.id);
  return ids;
}
function disagreement(groups, sources) {
  const g = idsOf(groups);
  const s = idsOf(sources);
  return {
    missing: [...s].filter((id) => !g.has(id)),
    extra: [...g].filter((id) => !s.has(id)),
    count: g.size,
  };
}

let emitted = emittedGroups();
let verified = null;
if (emitted) {
  verified = disagreement(emitted.batches, sourceBatches());
  if (verified.missing.length || verified.extra.length) {
    console.error(`bank counts: the emitted groups disagree with the batch files - ${verified.missing.length} item(s) in the batch files are not in the groups, ${verified.extra.length} in the groups are not in the batch files. Rebuilding them once.`);
    const rebuilt = spawnSync(process.execPath, ['scripts/bank-bundle.mjs'], { stdio: 'inherit' });
    if (rebuilt.status !== 0) {
      console.error('bank counts: bank-bundle failed, so no manifest is written.');
      process.exit(1);
    }
    emitted = emittedGroups();
    verified = disagreement(emitted.batches, sourceBatches());
    if (verified.missing.length || verified.extra.length) {
      const example = [...verified.missing, ...verified.extra].slice(0, 5).join(', ');
      console.error(`bank counts: the groups still disagree after a rebuild (${verified.missing.length} missing, ${verified.extra.length} extra: ${example}) - no manifest is written.`);
      process.exit(1);
    }
  }
  console.log(`bank counts: ${verified.count} item(s) in the emitted groups match the batch files.`);
}
const batches = emitted ? emitted.batches : sourceBatches();
const groupFiles = emitted ? emitted.files : batchNames().length;
const countedFrom = emitted ? `${genDir} (${groupFiles} emitted group file(s))` : `${BANK_INPUT} (batch files)`;

const counts = {};   // { track: { section: n } }
const topics = {};   // { track: { section: { topic: n } } }
const totals = {};   // { track: n }
const types = {};    // { track: { item_type: n } }
const standalone = {};   // { track: n } items that stand alone, outside a case set
const caseItems = {};    // { track: n } items that belong to a case set, counted like totals: screens
const caseScreens = {};  // { case_id: n } linked screens per case
const collectionCounts = {};  // { track: { collection_id: n } } items in each focused-practice collection
const caseList = [];     // [{ track, id }] in file order, so the first case is the same one the app opens
let items = 0;
let cases = 0;
const seenIds = new Set();
const seenCases = new Set();

/* A shipped case header does not say which track it belongs to; the items that point at it do.
   Read those first, so the picker can say how many case sets each track has instead of filing
   every set under NCLEX. */
const trackOfCase = {};
for (const { data } of batches) {
  for (const raw of data.items || []) {
    const cid = raw.case_id || raw.caseId;
    if (cid && !trackOfCase[cid]) trackOfCase[cid] = raw.track || 'gulf';
  }
}

for (const { data } of batches) {
  for (const raw of data.items || []) {
    /* An item can sit in more than one group (a case travels with the items it holds), so the
       count is per item, not per appearance. */
    if (raw.id) {
      if (seenIds.has(raw.id)) continue;
      seenIds.add(raw.id);
    }
    const track = raw.track || 'gulf';
    const section = raw.section || 'other';
    const topic = raw.topic || 'other';
    const type = raw.item_type || 'mcq';
    totals[track] = (totals[track] || 0) + 1;
    counts[track] = counts[track] || {};
    counts[track][section] = (counts[track][section] || 0) + 1;
    topics[track] = topics[track] || {};
    topics[track][section] = topics[track][section] || {};
    topics[track][section][topic] = (topics[track][section][topic] || 0) + 1;
    types[track] = types[track] || {};
    types[track][type] = (types[track][type] || 0) + 1;
    if (!raw.case_id && !raw.caseId) standalone[track] = (standalone[track] || 0) + 1;
    else caseItems[track] = (caseItems[track] || 0) + 1;
    if (raw.case_id || raw.caseId) { const cid = raw.case_id || raw.caseId; caseScreens[cid] = (caseScreens[cid] || 0) + 1; }
    /* Counted inside the walk, so a collection's size is taken over the same population as totals,
       after the same de-duplication: an item that appears in two groups is one item here too. */
    if (!raw.case_id && !raw.caseId) {
      const ctrack = String(raw.track || 'gulf').toLowerCase() === 'nclex' ? 'nclex' : 'gulf';
      const it = { section: raw.section, topic: raw.topic, tags: raw.tags, item_type: raw.item_type };
      for (const spec of COLLECTION_SPECS) {
        if (spec.cases || spec.track !== ctrack) continue;
        if (!collectionMatches(spec, it)) continue;
        collectionCounts[ctrack] = collectionCounts[ctrack] || {};
        collectionCounts[ctrack][spec.id] = (collectionCounts[ctrack][spec.id] || 0) + 1;
      }
    }
    items++;
  }
  for (const c of data.cases || []) {
    /* A case header travels with its items and can therefore appear in more than one group. */
    const caseKey = c.case_id || c.id;
    if (caseKey) {
      if (seenCases.has(caseKey)) continue;
      seenCases.add(caseKey);
    }
    const track = trackOfCase[c.case_id || c.id]
      || (c.items && c.items[0] && c.items[0].track) || c.track || 'nclex';
    cases++;
    totals[`${track}_cases`] = (totals[`${track}_cases`] || 0) + 1;
    caseList.push({ track, id: c.case_id || c.id });
  }
}

/* The focused-practice collections, counted here rather than in the screen.
   Study is a manifest screen: it reads the counts the build published and never loads the pool these
   items live in, so a card that counted the pool read zero on every visit. The predicates come from
   src/collections.mjs, the same file the app filters with, so the number on the card is the number of
   items the card's own link will open. Case sets are counted as sets in totals (`${track}_cases`),
   which is what their card prints, so they are not repeated here. */

/* The mock picker needs three numbers before a single group is loaded: how many items stand
   alone (so a set can be filled), how many case sets there are, and how many screens the first one
   has. Counting them here keeps the picker's numbers exact on the first paint. */
const casesByTrack = {};
for (const { track, id } of caseList) {
  const entry = casesByTrack[track] = casesByTrack[track] || { count: 0, first: null };
  entry.count++;
  if (!entry.first) entry.first = { id, screens: caseScreens[id] || 0 };
}

/* The mock picker opens casesByTrack[track].first, so "first" is behaviour, not a number. The group
   files are written in a different order than the batch files were, which moved it from the case the
   picker has always opened to another one. Keep the case that was already named there whenever the
   set still holds it; a build should not quietly change which case a learner lands on. */
for (const track of Object.keys(casesByTrack)) {
  const prevFirst = index.casesByTrack && index.casesByTrack[track] && index.casesByTrack[track].first;
  const prevId = prevFirst && prevFirst.id;
  if (!prevId) continue;
  if (!caseList.some((c) => c.track === track && c.id === prevId)) continue;
  casesByTrack[track].first = { id: prevId, screens: caseScreens[prevId] || prevFirst.screens || 0 };
}

/* Write the numbers into the blocks that are already there, keeping their key order. Replacing a
   block wholesale re-orders every key and turns a two-value change into a thousand-line diff, which
   is the opposite of what a reviewer needs. */
function keepOrder(prev, next) {
  if (!prev || typeof prev !== 'object' || Array.isArray(prev)) return next;
  if (!next || typeof next !== 'object' || Array.isArray(next)) return next;
  const out = {};
  for (const k of Object.keys(prev)) if (k in next) out[k] = keepOrder(prev[k], next[k]);
  for (const k of Object.keys(next).sort()) if (!(k in out)) out[k] = next[k];
  return out;
}

index.counts = keepOrder(index.counts, counts);
index.standalone = keepOrder(index.standalone, standalone);
index.caseItems = keepOrder(index.caseItems, caseItems);
index.collections = keepOrder(index.collections, collectionCounts);
index.casesByTrack = keepOrder(index.casesByTrack, casesByTrack);
index.topics = keepOrder(index.topics, topics);
index.types = keepOrder(index.types, types);
index.totals = keepOrder(index.totals, totals);
index.summary = { items, cases, files: groupFiles, counted_from: countedFrom };
writeJson(indexPath, index);
console.log(`bank counts: ${items} items, ${cases} cases, from ${countedFrom}`);
for (const [track, byId] of Object.entries(collectionCounts)) {
  console.log(`  ${track} collections: ${Object.entries(byId).map(([id, n]) => `${id} ${n}`).join(', ')}`);
}
