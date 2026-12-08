/**
 * Writes the per-track and per-section counts into public/bank/index.json.
 *
 * The landing needs four numbers, not a question bank: how many items each track has and how many
 * in each section. Without them the app has to download all 101 batch files to count, which is what
 * made the landing page slow. This runs at build time, over files that are already on disk, so the
 * landing can read one small manifest and fetch a batch only when a session starts.
 *
 * Idempotent: it rewrites the counts block from the batch files every run, so a bank that changes
 * cannot leave stale numbers behind.
 */
import fs from 'fs';
import path from 'path';

const dir = 'public/bank';
const indexPath = path.join(dir, 'index.json');
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const files = (index.files || []).filter((f) => f !== '_fixtures.json');

const counts = {};   // { track: { section: n } }
const topics = {};   // { track: { section: { topic: n } } }
const totals = {};   // { track: n }
const types = {};    // { track: { item_type: n } }
const standalone = {};   // { track: n } items that stand alone, outside a case set
const caseScreens = {};  // { case_id: n } linked screens per case
const caseList = [];     // [{ track, id }] in file order, so the first case is the same one the app opens
let items = 0;
let cases = 0;

/* A shipped case header does not say which track it belongs to; the items that point at it do.
   Read those first, so the picker can say how many case sets each track has instead of filing
   every set under NCLEX. */
const trackOfCase = {};
for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const raw of data.items || []) {
    const cid = raw.case_id || raw.caseId;
    if (cid && !trackOfCase[cid]) trackOfCase[cid] = raw.track || 'gulf';
  }
}

for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const raw of data.items || []) {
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
    if (raw.case_id || raw.caseId) { const cid = raw.case_id || raw.caseId; caseScreens[cid] = (caseScreens[cid] || 0) + 1; }
    items++;
  }
  for (const c of data.cases || []) {
    const track = trackOfCase[c.case_id || c.id]
      || (c.items && c.items[0] && c.items[0].track) || c.track || 'nclex';
    cases++;
    totals[`${track}_cases`] = (totals[`${track}_cases`] || 0) + 1;
    caseList.push({ track, id: c.case_id || c.id });
  }
}

/* The mock picker needs three numbers before a single batch file is loaded: how many items stand
   alone (so a set can be filled), how many case sets there are, and how many screens the first one
   has. Counting them here keeps the picker's numbers exact on the first paint. */
const casesByTrack = {};
for (const { track, id } of caseList) {
  const entry = casesByTrack[track] = casesByTrack[track] || { count: 0, first: null };
  entry.count++;
  if (!entry.first) entry.first = { id, screens: caseScreens[id] || 0 };
}

index.counts = counts;
index.standalone = standalone;
index.casesByTrack = casesByTrack;
index.topics = topics;
index.types = types;
index.totals = totals;
index.summary = { items, cases, files: files.length };
fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');
console.log(`bank counts: ${items} items, ${cases} cases, ${files.length} files`);
