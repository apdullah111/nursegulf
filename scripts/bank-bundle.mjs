/**
 * Bundles the question bank into the app as data, split by what a screen needs and when.
 *
 * The bank used to be 101 JSON files fetched when a session began: on a phone that is minutes, and
 * the picker could only count what had arrived. Here the same files are emitted as JS modules the
 * app imports, in two families:
 *
 *   exam-*    what a question needs the moment it is on screen: stem, options, the answer, the
 *             metadata and the case linkage. Preloaded from the picker, so Start is a read.
 *   review-*  the rationale, the wrong-answer explanations and the key point. Only the review
 *             screen reads these, minutes later, so they stream in the background and attach by id.
 *
 * Generated, never edited by hand. Runs before the build.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'node:zlib';
import { GROUP_CEILING, INDEX_CEILING, overCeiling, ceilingMessage, indexOverCeiling } from './bank-ceiling.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const dir = BANK_SERVED;
const outDir = 'src/generated/bank';
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const files = batchNames();
const REVIEW_KEYS = ['explanation_correct', 'explanations_wrong', 'key_point', 'row_notes'];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

/* The key is not shipped at all: correct_index, correct_indices and a matrix or bowtie item's row
   answers are served one item at a time from the account database (src/keys.ts). A section module
   that carried them was one request for every answer in that section. */
const KEY_FIELDS = ['correct_index', 'correct_indices'];
const ROW_KEY_FIELDS = ['correct', 'correct_column', 'correct_index', 'answer', 'correct_indices'];
const stripKey = (item) => {
  const copy = { ...item };
  REVIEW_KEYS.forEach((k) => delete copy[k]);
  KEY_FIELDS.forEach((k) => delete copy[k]);
  const itn = copy.interaction;
  if (itn && typeof itn === 'object') {
    const next = { ...itn };
    delete next.correct;
    delete next.correct_indices;
    if (Array.isArray(next.rows)) {
      next.rows = next.rows.map((r) => {
        if (!r || typeof r !== 'object') return r;
        const row = { ...r };
        ROW_KEY_FIELDS.forEach((k) => delete row[k]);
        return row;
      });
    }
    copy.interaction = next;
  }
  return copy;
};
const examOf = (item) => stripKey(item);
/* w is the wrong-option reasons keyed by option index, and it travels as written: the loader keys
   the renderer off those keys and never off position. n carries a matrix item's per-row notes,
   which are not per-option and so are not part of w. */
/* The rationale travels with the key now, so the review group is a shape the loader still accepts
   and nothing more. Keeping the entry (empty) means the review screen never sits in its "rationale
   is still loading" state waiting for a payload that is not coming. */
const reviewOf = (item) => [item.id, { e: '', w: {}, k: '' }];

let groups = 0;
let examBytes = 0;
let reviewBytes = 0;
const groupSizes = [];
const gz = (str) => zlib.gzipSync(Buffer.from(str, 'utf8'), { level: 9 }).length;

/* One group per (track, section), and nothing about the count is typed in this file: the group set is
   whatever keys the bank holds, so adding a section adds a group and adding items to a section grows
   its group rather than the number of groups. (A `const GROUP = 10` sat here until 8 December, left
   over from the old ten-files-at-a-time chunking and used by nothing; it read like a tuning knob and
   was not one.)

   Group by what a screen asks for, not by input file. The old chunking took ten files at a time,
   and because every input file mixes sections, each section ended up spread across seven to nine of
   the eleven groups: a per-section loader would have imported most of the bank to answer one
   section. Here every (track, section) becomes one group, so a section costs its own items and
   nothing else. The review entries for a section travel in the matching review group, so the review
   screen never fetches across a group boundary. */
const byKey = new Map();
const caseBytes = new Map();
for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, f), 'utf8'));
  const perKey = new Map();
  (data.items || []).forEach((it) => {
    const key = `${it.track || ''}|${it.section || 'unfiled'}`;
    if (!perKey.has(key)) perKey.set(key, []);
    perKey.get(key).push(it);
  });
  for (const [key, items] of perKey) {
    if (!byKey.has(key)) byKey.set(key, new Map());
    const m = byKey.get(key);
    const prev = m.get(f) || { file: f, data: { ...data, items: [], cases: [] } };
    prev.data.items.push(...items);
    m.set(f, prev);
  }
}

/* A case has to travel with the items it contains, and a case's items can sit in one section while
   the case header came from a file that also fed other sections. Each section group gets the case
   headers whose items it actually holds; the same case header may therefore appear in more than one
   group, which loadBank() already tolerates because it merges cases by id. */
const keyNames = [...byKey.keys()].sort();
const groupOfKey = {};
keyNames.forEach((k, i) => { groupOfKey[k] = i + 1; });

const caseSizes = {};
const shardPool = {};
for (const key of keyNames) {
  const m = byKey.get(key);
  const n = String(groupOfKey[key]).padStart(2, '0');
  const examBatches = [];
  const reviewEntries = [];
  for (const [f, b] of m) {
    const ids = new Set(b.data.items.map((i) => i.id));
    const all = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, f), 'utf8'));
    /* A shipped case header carries no list of its own screens: the link runs the other way, from
       each item's case_id up to the header. So a header belongs in this group when an item in the
       group names it. A header that does carry an items/screens list still matches by id, so both
       shapes travel. Keeping only the second shape dropped every case from every group. */
    const caseIds = new Set(b.data.items.map((i) => i.case_id || i.caseId).filter(Boolean));
    const keep = (all.cases || []).filter((c) => {
      const own = c.case_id || c.id;
      if (own && caseIds.has(own)) return true;
      const kids = c.items || c.screens || [];
      return kids.some((ci) => ids.has(typeof ci === 'string' ? ci : ci?.id));
    });
    /* A case header carries its own copies of the items; they are the same questions and go
       through the same stripping, or a case screen would hand back the key the item route holds. */
    b.data.cases = keep.map((c) => (Array.isArray(c.items) ? { ...c, items: c.items.map(examOf) } : c));
    caseSizes[key] = (caseSizes[key] || 0) + JSON.stringify(keep).length;
    examBatches.push({ file: f, data: { ...b.data, items: b.data.items.map(examOf) } });
    b.data.items.forEach((it) => reviewEntries.push(reviewOf(it)));
    shardPool[key] = (shardPool[key] || []).concat(b.data.items.map(examOf));
  }
  const examBody = JSON.stringify(examBatches);
  const reviewBody = JSON.stringify(reviewEntries);
  examBytes += examBody.length;
  reviewBytes += reviewBody.length;
  groupSizes.push({ key, exam: gz(examBody), review: gz(reviewBody) });
  fs.writeFileSync(path.join(outDir, `exam-group-${n}.ts`),
    `/* generated by scripts/bank-bundle.mjs - do not edit */\nconst batches: { file: string; data: any }[] = ${examBody};\nexport default batches;\n`);
  fs.writeFileSync(path.join(outDir, `review-group-${n}.ts`),
    `/* generated by scripts/bank-bundle.mjs - do not edit */\nconst entries: [string, { e: string; w: Record<string, string>; k: string; n?: string[] }][] = ${reviewBody};\nexport default entries;\n`);
}
/* The entry route needs a session, not a bank. A shard of the first few items of every section is
   a tenth of the exam payload and still covers all four sections, so a mixed session can start
   without the other 90% of the questions having arrived. The rest streams in behind it. */
const SHARD_PER_SECTION = 15;
const shards = {};
for (const key of keyNames) {
  const [track] = key.split('|');
  const items = (shardPool[key] || [])
    .filter((i) => !i.case_id && !i.caseId)
    .slice()
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .slice(0, SHARD_PER_SECTION);
  shards[track] = (shards[track] || []).concat(items);
}
for (const [track, items] of Object.entries(shards)) {
  fs.writeFileSync(path.join(outDir, `shard-${track}.ts`),
    `/* generated by scripts/bank-bundle.mjs - do not edit */\nconst items: any[] = ${JSON.stringify(items)};\nexport default items;\n`);
}

const groupTotal = keyNames.length;
fs.writeFileSync(path.join(outDir, 'groups.ts'),
  '/* generated by scripts/bank-bundle.mjs - do not edit */\n'
  + 'export const GROUP_OF_SECTION: Record<string, number> = ' + JSON.stringify(groupOfKey) + ';\n'
  + 'export const GROUP_COUNT = ' + groupTotal + ';\n');

/* Two ceilings, checked here because this is the step that decides how much a section ships. A trip
   fails the build rather than printing a warning: a warning in a build log is a number nobody reads,
   which is the whole lesson of the audit's section 12. */
const over = overCeiling(groupSizes, GROUP_CEILING);
if (over.length) {
  console.error(ceilingMessage(over, GROUP_CEILING));
  process.exit(1);
}
const indexPath = path.join(dir, 'index.json');
const indexBytes = gz(fs.readFileSync(indexPath, 'utf8'));
if (indexOverCeiling(indexBytes, INDEX_CEILING)) {
  console.error(
    `bank-bundle: FAILED - public/bank/index.json is ${indexBytes} bytes gzipped, over the ${INDEX_CEILING}-byte ceiling.\n` +
      '  Every visitor loads it before anything can be picked, so it is the one file whose growth is\n' +
      '  on the critical path. Shrink it (drop a key the picker does not read) rather than raise this.'
  );
  process.exit(1);
}

const heaviest = groupSizes.slice().sort((a, b) => Math.max(b.exam, b.review) - Math.max(a.exam, a.review))[0];
console.log(`bank-ceiling: heaviest section ${heaviest.key} ${heaviest.exam} exam / ${heaviest.review} review bytes gzipped, ceiling ${GROUP_CEILING}; index.json ${indexBytes} bytes, ceiling ${INDEX_CEILING}`);

const mb = (n) => (n / 1048576).toFixed(2);
console.log(`bank bundle: ${files.length} files in ${groupTotal} section group(s); exam payload ${mb(examBytes)} MB, review payload ${mb(reviewBytes)} MB`);
for (const g of groupSizes) console.log(`  ${g.key.padEnd(42)} exam ${g.exam} review ${g.review} bytes gzipped`);
