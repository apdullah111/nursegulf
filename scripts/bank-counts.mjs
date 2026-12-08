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
  const files = (index.files || []).filter((f) => f !== '_fixtures.json');
  return files.map((f) => ({ file: f, data: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));
}

const emitted = emittedGroups();
const batches = emitted ? emitted.batches : sourceBatches();
const groupFiles = emitted ? emitted.files : (index.files || []).length;
const countedFrom = emitted ? `${genDir} (${groupFiles} emitted group file(s))` : `${dir} (batch files)`;

const counts = {};   // { track: { section: n } }
const topics = {};   // { track: { section: { topic: n } } }
const totals = {};   // { track: n }
const types = {};    // { track: { item_type: n } }
const standalone = {};   // { track: n } items that stand alone, outside a case set
const caseItems = {};    // { track: n } items that belong to a case set, counted like totals: screens
const caseScreens = {};  // { case_id: n } linked screens per case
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
index.casesByTrack = keepOrder(index.casesByTrack, casesByTrack);
index.topics = keepOrder(index.topics, topics);
index.types = keepOrder(index.types, types);
index.totals = keepOrder(index.totals, totals);
index.summary = { items, cases, files: groupFiles, counted_from: countedFrom };
fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');
console.log(`bank counts: ${items} items, ${cases} cases, from ${countedFrom}`);
