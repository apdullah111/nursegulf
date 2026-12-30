#!/usr/bin/env node
// census_served.mjs - the served bank's option-length census, self-contained, so it survives /tmp
// being cleared (it did not on 27 Dec: the previous version lived in /tmp and was gone by the next run).
//
// entry bundle -> the exam-group chunks it names -> the batch items embedded in them -> keys joined
// from the tip's bank-input by id. Prints the measures the census has used, per item type and
// overall, plus the join check (ids in the served bank that the tip does not have).
//
// usage: node census_served.mjs <host-base-url> <tip-bank-input-dir>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOST = (process.argv[2] || 'https://nursegulf.pages.dev').replace(/\/$/, '');
const TIPDIR = process.argv[3] || '/tmp/abw/bank-input';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'census-'));

async function get(u) {
  const r = await fetch(u, { headers: { 'cache-control': 'no-cache' } });
  if (!r.ok) throw new Error(u + ' -> ' + r.status);
  return r.text();
}
function arr(src) {
  const i = src.indexOf('const e=[');
  if (i < 0) throw new Error('no const e=[');
  const j = src.indexOf('[', i);
  let depth = 0, inStr = null, esc = false;
  for (let k = j; k < src.length; k++) {
    const c = src[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') { depth--; if (depth === 0) return src.slice(j, k + 1); }
  }
  throw new Error('unbalanced array literal');
}
const html = await get(HOST + '/');
const entry = (html.match(/assets\/index-[\w-]+\.js/) || [])[0];
if (!entry) throw new Error('no entry bundle named in the served HTML');
const entrySrc = await get(HOST + '/' + entry);
const chunks = [...new Set(entrySrc.match(/exam-group-[\w-]+\.js/g) || [])].sort();
if (!chunks.length) throw new Error('entry names no exam-group chunks');
const items = [];
for (const c of chunks) {
  const src = await get(HOST + '/assets/' + c);
  const data = new Function('return ' + arr(src))();
  for (const batch of data) for (const it of (batch.data && batch.data.items) || []) items.push(it);
}
// NOT-RUN RATHER THAN A CRASH: an instrument that cannot read the tip it judges must say so in
// its own words. On 28 Dec a wiped /tmp left the default TIPDIR missing and this file died with a
// raw ENOENT, which in a pipeline looks identical to no output at all - the failure mode that makes
// a clean verdict and a broken instrument print the same thing.
if (!fs.existsSync(TIPDIR) || !fs.readdirSync(TIPDIR).some((f) => /^batch-.*\.json$/.test(f))) {
  console.log('NOT-RUN: the tip bank-input directory ' + TIPDIR + ' is missing or holds no batch-*.json, so the served items cannot be keyed. Nothing was measured.');
  process.exit(3);
}
const keys = new Map();
for (const f of fs.readdirSync(TIPDIR).filter((x) => /^batch-.*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(path.join(TIPDIR, f), 'utf8'));
  for (const it of (Array.isArray(d) ? d : d.items || [])) if (it.id) keys.set(it.id, it.correct_index);
}
const len = (o) => (typeof o === 'string' ? o.length : String((o && o.text) || '').length);
// TIE RULE, stated because it decides the answer: options are ordered by length descending, and two
// options of the same length keep their original order, so every option gets a distinct rank 1..4 and
// the four shares always sum to the population. A tie therefore favours the option that comes first in
// the item. Any comparison with a figure produced under a different tie rule is a comparison of two
// different measurements, not of two banks.
function ranks(sel) {
  const out = { n: 0, rank: [0, 0, 0, 0], byTrack: {}, nokey: 0 };
  for (const it of sel) {
    const o = it.options || [];
    if (o.length !== 4) continue;
    const ki = keys.get(it.id);
    if (typeof ki !== 'number' || ki >= 4) { out.nokey++; continue; }
    const order = o.map((x, i) => [len(x), i]).sort((a, b) => (b[0] - a[0]) || (a[1] - b[1]));
    const r = order.findIndex(([, i]) => i === ki);
    out.n++;
    out.rank[r]++;
    const t = (it.track || 'unknown').toString();
    (out.byTrack[t] = out.byTrack[t] || { n: 0, rank: [0, 0, 0, 0] });
    out.byTrack[t].n++;
    out.byTrack[t].rank[r]++;
  }
  return out;
}
function report(sel, label) {
  const r = ranks(sel);
  const p = (x) => (r.n ? (100 * x / r.n).toFixed(2) : 'n/a');
  console.log(label + ': items=' + sel.length + ' judged=' + r.n + ' no-key=' + r.nokey +
    ' | longest ' + r.rank[0] + ' (' + p(r.rank[0]) + '%)' +
    ' | second ' + r.rank[1] + ' (' + p(r.rank[1]) + '%)' +
    ' | third ' + r.rank[2] + ' (' + p(r.rank[2]) + '%)' +
    ' | shortest ' + r.rank[3] + ' (' + p(r.rank[3]) + '%)');
  return r;
}
const four = items.filter((i) => (i.options || []).length === 4);
const all = report(four, 'ALL four-option');
for (const t of Object.keys(all.byTrack).sort()) {
  const tr = all.byTrack[t];
  const p = (x) => (tr.n ? (100 * x / tr.n).toFixed(2) : 'n/a');
  console.log('  track ' + t + ': judged=' + tr.n + ' | longest ' + p(tr.rank[0]) + '% | SECOND ' + p(tr.rank[1]) + '% | third ' + p(tr.rank[2]) + '% | shortest ' + p(tr.rank[3]) + '%');
}
const pAll = (x) => (all.n ? (100 * x / all.n).toFixed(2) : 'n/a');
console.log('SECOND-LONGEST, the published number: ' + pAll(all.rank[1]) + '% of ' + all.n + ' judged items');
report(items.filter((i) => (i.item_type || i.itemType) === 'case_study'), 'case_study only');
console.log('host=' + HOST + ' entry=' + entry + ' chunks=' + chunks.length + ' items=' + items.length);
console.log('served ids missing from the tip bank-input:', items.filter((i) => !keys.has(i.id)).length);
