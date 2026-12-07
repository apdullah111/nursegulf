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
let items = 0;
let cases = 0;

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
    items++;
  }
  for (const c of data.cases || []) {
    const track = (c.items && c.items[0] && c.items[0].track) || c.track || 'nclex';
    cases++;
    totals[`${track}_cases`] = (totals[`${track}_cases`] || 0) + 1;
  }
}

index.counts = counts;
index.topics = topics;
index.types = types;
index.totals = totals;
index.summary = { items, cases, files: files.length };
fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');
console.log(`bank counts: ${items} items, ${cases} cases, ${files.length} files`);
