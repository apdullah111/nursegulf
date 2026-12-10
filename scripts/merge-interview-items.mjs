#!/usr/bin/env node
/**
 * Merges a fragment of interview questions into public/interview/bank.json.
 *
 * Two agents write this bank: one owns the hospital cards (profile, hiring, wards, application
 * record, photographs) and one owns the questions. A patch against the whole file means whichever
 * of them lands second loses the other's work, so the questions travel as a fragment of just the
 * items for named collections, and this script puts them in.
 *
 *   node scripts/merge-interview-items.mjs data/interview-items-kuwait.json
 *   node scripts/merge-interview-items.mjs <fragment> --bank <path> --dry-run
 *
 * The fragment is {"collections": [{"id", "items"?, "finding_append"?, "items_update"?}, ...]}.
 * A collection entry carries either or both:
 *
 *   items           replaces that collection's items array outright, so a second run is a no-op
 *                   rather than a duplication.
 *   reported        replaces that collection's reported-questions block: the questions candidates
 *                   were asked at its interview, in the order they were reported. Idempotent for
 *                   the same reason items is.
 *   reported_title  the heading over that block, when the default one would be wrong.
 *   items_update    a list of {"id", "set"} applied to named items already in that collection,
 *                   for fixing one option in a collection whose items are somebody else's to own.
 *                   Only the fields named in "set" are written.
 *   finding_append  appended to the collection's finding once. It is skipped when the text is
 *                   already in the finding, which is what makes a re-run safe.
 *
 * It refuses, and writes nothing, when: a collection id in the fragment is not in the bank (a merge
 * that skipped an id quietly would leave a card claiming questions it does not have); an item id in
 * items_update is not in that collection; an item id repeats inside the fragment or across the
 * merged bank; an item is not answerable (four options, a correct index inside them, a why); or a
 * source is neither null nor an object with a label string. Every refusal names the collection and
 * the item, and nothing is written unless the whole fragment passes.
 *
 * FORMATTING WARNING (measured 10 Dec 2026): this script writes the bank as JSON.stringify(bank,
 * null, 2) plus a trailing newline, but public/interview/bank.json is stored at indent 1 with no
 * trailing newline. Running it on the bank therefore reflows the whole file: 1,741,379 bytes in and
 * 1,867,272 bytes out that day, which buries a one-item change in a whole-file diff. Until the two
 * are aligned, a targeted edit of the named items is the smaller change, and anyone running this
 * script against bank.json should expect the reflow and say so in the commit message.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const fragmentPath = args.find((a) => !a.startsWith('--') && !a.startsWith('-'));
const bankPath = args.includes('--bank') ? args[args.indexOf('--bank') + 1] : 'public/interview/bank.json';
const dryRun = args.includes('--dry-run');

if (!fragmentPath) {
  console.error('usage: node scripts/merge-interview-items.mjs <fragment.json> [--bank <path>] [--dry-run]');
  process.exit(2);
}

const fail = (lines) => {
  console.error('REFUSED, nothing written:');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

let bank, fragment;
try {
  bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
} catch (e) {
  fail([`cannot read the bank at ${bankPath}: ${e.message}`]);
}
try {
  fragment = JSON.parse(fs.readFileSync(fragmentPath, 'utf8'));
} catch (e) {
  fail([`cannot read the fragment at ${fragmentPath}: ${e.message}`]);
}

const entries = Array.isArray(fragment) ? fragment : fragment.collections || [];
if (!entries.length) fail([`${fragmentPath} holds no collections`]);

const collections = bank.collections || [];
const byId = new Map(collections.map((c) => [c.id, c]));

/* A collection the bank does not have yet travels with a "create" block naming the fields it
   should be born with, so a fragment can add a set of its own without a second writer touching
   bank.json. Everything the renderer reads is set here; items and reported stay on the entry. */
const creatable = new Map();
for (const e of entries) {
  if (e.create === undefined) continue;
  if (!e.create || typeof e.create !== 'object' || Array.isArray(e.create)) {
    fail([`${e.id}: create is not an object`]);
  }
  if (e.create.id !== undefined && e.create.id !== e.id) {
    fail([`${e.id}: create.id is ${JSON.stringify(e.create.id)} and does not match the collection id`]);
  }
  if (typeof e.create.name !== 'string' || !e.create.name.trim()) fail([`${e.id}: create.name missing`]);
  if (typeof e.create.kind !== 'string' || !e.create.kind.trim()) fail([`${e.id}: create.kind missing`]);
  for (const field of ['items', 'reported', 'reported_title', 'finding_set']) {
    if (e.create[field] !== undefined) fail([`${e.id}: create carries ${field}; put it on the entry instead`]);
  }
  creatable.set(e.id, e.create);
}

const missing = entries.map((e) => e.id).filter((id) => !byId.has(id) && !creatable.has(id));
if (missing.length) {
  fail([
    `these collection ids are in the fragment, are not in ${bankPath} and carry no create block:`,
    ...missing.map((id) => `  - ${id}`),
    `the bank has ${collections.length} collections: ${collections.map((c) => c.id).join(', ')}`,
  ]);
}

/* Shape problems, checked before anything is written. The renderer reads item.options,
   item.correct and item.source.label directly, so an item of the wrong shape publishes a
   question with no usable answer and no source line, and nothing says so. */
const problems = [];
const seenIds = new Map();
for (const c of collections) {
  for (const it of c.items || []) seenIds.set(it.id, c.id);
}
const checkItem = (it, where, options) => {
  if (!it || typeof it !== 'object') return problems.push(`${where}: not an object`);
  if (typeof it.id !== 'string' || !it.id.trim()) problems.push(`${where}: id missing`);
  if (!Array.isArray(it.options) || it.options.length !== 4) problems.push(`${where}: options is not an array of 4`);
  else if (new Set(it.options).size !== it.options.length) problems.push(`${where}: duplicate option text`);
  if (!Number.isInteger(it.correct) || !Array.isArray(it.options) || it.correct < 0 || it.correct >= it.options.length) {
    problems.push(`${where}: correct is not an index into options`);
  }
  if (typeof it.why !== 'string' || !it.why.trim()) problems.push(`${where}: why missing`);
  if (it.origin !== 'account' && it.origin !== 'generic') problems.push(`${where}: origin is ${JSON.stringify(it.origin)}`);
  if (it.source !== null && it.source !== undefined) {
    if (typeof it.source !== 'object' || Array.isArray(it.source)) problems.push(`${where}: source is not an object`);
    else {
      if (typeof it.source.label !== 'string' || !it.source.label.trim()) problems.push(`${where}: source.label missing`);
      if (it.source.url !== null && it.source.url !== undefined && (typeof it.source.url !== 'string' || !it.source.url.trim())) {
        problems.push(`${where}: source.url is neither null nor a string`);
      }
    }
  }
};

for (const entry of entries) {
  if (entry.reported !== undefined && !Array.isArray(entry.reported)) problems.push(`${entry.id}: reported is not an array`);
  for (const [gi, g] of (entry.reported || []).entries()) {
    if (!g || typeof g !== 'object') { problems.push(`${entry.id}: reported[${gi}] is not an object`); continue; }
    if (!Array.isArray(g.questions) || !g.questions.length) { problems.push(`${entry.id}: reported[${gi}] has no questions`); continue; }
    for (const [qi, q] of g.questions.entries()) {
      if (!q || typeof q.text !== 'string' || !q.text.trim()) problems.push(`${entry.id}: reported[${gi}].questions[${qi}] has no text`);
    }
  }
  if (entry.items !== undefined && !Array.isArray(entry.items)) {
    problems.push(`${entry.id}: items is not an array`);
    continue;
  }
  for (const [i, it] of (entry.items || []).entries()) {
    const where = `${entry.id}/${it && it.id ? it.id : `items[${i}]`}`;
    checkItem(it, where);
    const owner = seenIds.get(it && it.id);
    if (owner && !entries.some((e) => e.id === owner)) problems.push(`${where}: id already used by ${owner}`);
    const dupes = (entry.items || []).filter((x) => x && it && x.id === it.id).length;
    if (dupes > 1) problems.push(`${where}: id appears ${dupes} times in the fragment`);
  }
  if (entry.items_update !== undefined) {
    if (!Array.isArray(entry.items_update)) {
      problems.push(`${entry.id}: items_update is not an array`);
      continue;
    }
    const c = byId.get(entry.id);
    const ids = new Set((c.items || []).map((it) => it.id));
    for (const u of entry.items_update) {
      if (!u || typeof u.id !== 'string' || !u.id.trim()) {
        problems.push(`${entry.id}: an items_update entry has no id`);
        continue;
      }
      if (!ids.has(u.id)) problems.push(`${entry.id}/${u.id}: items_update names an item that is not in this collection`);
      if (!u.set || typeof u.set !== 'object' || Array.isArray(u.set) || !Object.keys(u.set).length) {
        problems.push(`${entry.id}/${u.id}: items_update has no fields to set`);
      }
    }
  }
}
if (problems.length) fail(problems);

/* Apply. Items are replaced, not appended, so the same fragment twice is the same file. */
const report = [];
for (const entry of entries) {
  let c = byId.get(entry.id);
  if (!c) {
    c = { ...creatable.get(entry.id), id: entry.id, items: [], reported: [] };
    collections.push(c);
    byId.set(c.id, c);
    report.push(`${entry.id}: collection created`);
  }
  const before = (c.items || []).length;
  let updated = 0;
  if (Array.isArray(entry.items)) c.items = entry.items.map((it) => ({ ...it }));
  if (Array.isArray(entry.items_update)) {
    for (const u of entry.items_update) {
      const target = (c.items || []).find((it) => it.id === u.id);
      Object.assign(target, u.set);
      updated += 1;
    }
  }
  let reportedChanged = false;
  if (Array.isArray(entry.reported)) {
    const before = JSON.stringify(c.reported || null);
    /* Every field on a reported question is kept, not rebuilt as text alone: the licensing set
       carries its answer and its provenance there, and the renderer reads only text and answer. */
    c.reported = entry.reported.map((g) => ({ ...(g.title ? { title: g.title } : {}), questions: g.questions.map((q) => ({ ...q })) }));
    if (typeof entry.reported_title === 'string' && entry.reported_title.trim()) c.reported_title = entry.reported_title.trim();
    reportedChanged = before !== JSON.stringify(c.reported);
  }
  if (typeof entry.finding_set === 'string' && entry.finding_set.trim()) c.finding = entry.finding_set.trim();
  let findingChanged = false;
  if (typeof entry.finding_append === 'string' && entry.finding_append.trim()) {
    const add = entry.finding_append.trim();
    const current = typeof c.finding === 'string' ? c.finding.trim() : '';
    if (!current.includes(add)) {
      c.finding = current ? `${current} ${add}` : add;
      findingChanged = true;
    }
  }
  const bits = [];
  if (Array.isArray(entry.items)) bits.push(`items ${before} -> ${c.items.length}`);
  if (updated) bits.push(`${updated} item(s) updated in place`);
  if (reportedChanged) bits.push(`reported questions ${(c.reported || []).reduce((n, g) => n + g.questions.length, 0)}`);
  bits.push(findingChanged ? 'finding appended' : 'finding unchanged');
  report.push(`${entry.id}: ${bits.join(', ')}`);
}

const out = JSON.stringify(bank, null, 2) + '\n';
if (dryRun) {
  console.log('DRY RUN, nothing written');
} else {
  fs.writeFileSync(bankPath, out);
}
for (const line of report) console.log('  ' + line);
console.log(`${dryRun ? 'would write' : 'wrote'} ${bankPath}: ${collections.reduce((n, c) => n + (c.items || []).length, 0)} items across ${collections.length} collections`);
