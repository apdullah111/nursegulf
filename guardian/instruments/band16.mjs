#!/usr/bin/env node
// band16.mjs - the 16+ character spread band, on the gate's own definition, measured on the served
// bank and cross-checked against the tip's bank-input.
//
// WHY THIS BAND AND NOT THE PERCENTAGE: the second-longest share falls when items become ties, and
// equalising options creates ties. Ties leave the judged population, so the share can improve while
// the cue is only being relocated. The 16+ band is where a length cue is readable at all, so its
// size is the measure that cannot be bought by making items flat.
//
// usage: node band16.mjs <host-base-url> <tip-bank-input-dir> [rule-module-path]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rankShare, longestShare } from '/tmp/abw/scripts/option-length-rule.mjs';

const HOST = (process.argv[2] || 'https://nursegulf.pages.dev').replace(/\/$/, '');
const TIPDIR = process.argv[3] || '/tmp/abw/bank-input';
const SPREAD_FLOOR = 16;

async function get(u) { const r = await fetch(u, { headers: { 'cache-control': 'no-cache' } }); if (!r.ok) throw new Error(u + ' -> ' + r.status); return r.text(); }
function arr(src) {
  const i = src.indexOf('const e=['); if (i < 0) throw new Error('no const e=[');
  const j = src.indexOf('[', i); let depth = 0, inStr = null, esc = false;
  for (let k = j; k < src.length; k++) { const c = src[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '[' || c === '{') depth++; else if (c === ']' || c === '}') { depth--; if (depth === 0) return src.slice(j, k + 1); } }
  throw new Error('unbalanced');
}
// OFFLINE: pass "-" as the host to measure a historical tree's bank-input alone, with no fetch.
const OFFLINE = HOST === '-';
const html = OFFLINE ? '' : await get(HOST + '/');
let entry = '(offline)', chunks = [], served = [];
if (!OFFLINE) {
  entry = (html.match(/assets\/index-[\w-]+\.js/) || [])[0];
  const entrySrc = await get(HOST + '/' + entry);
  chunks = [...new Set(entrySrc.match(/exam-group-[\w-]+\.js/g) || [])].sort();
  for (const c of chunks) {
    const data = new Function('return ' + arr(await get(HOST + '/assets/' + c)))();
    for (const b of data) for (const it of (b.data && b.data.items) || []) served.push(it);
  }
}
const keys = new Map();
for (const f of fs.readdirSync(TIPDIR).filter((x) => /^batch-.*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(path.join(TIPDIR, f), 'utf8'));
  for (const it of (Array.isArray(d) ? d : d.items || [])) if (it.id) keys.set(it.id, it.correct_index);
}
const tipItems = [];
for (const f of fs.readdirSync(TIPDIR).filter((x) => /^batch-.*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(path.join(TIPDIR, f), 'utf8'));
  for (const it of (Array.isArray(d) ? d : d.items || [])) tipItems.push(it);
}
const lens = (it) => (it.options || []).map((o) => String(typeof o === 'string' ? o : (o && o.text) || '').trim().length);
function report(items, label) {
  const four = items.filter((i) => (i.options || []).length === 4 && Number.isInteger(keys.get(i.id)));
  const band = four.filter((i) => { const L = lens(i); return Math.max(...L) - Math.min(...L) >= SPREAD_FLOOR; });
  const ent = (sel) => sel.map((i) => ({ lens: lens(i), key: keys.get(i.id) }));
  const r = rankShare(ent(band));
  const L = longestShare(ent(band));
  const p = (x) => (100 * x).toFixed(2);
  console.log(`${label}: four-option=${four.length} | BAND 16+=${band.length} (${p(band.length / four.length)}% of four-option)` +
    ` | in-band judged=${r.n} flat=${r.flat} tied=${r.tied}` +
    ` | longest ${p(r.share.longest)}% SECOND ${p(r.share.second)}% third ${p(r.share.third)}% shortest ${p(r.share.shortest)}%` +
    ` | longest-picker random ${p(L.random)}% earliest ${p(L.earliest)}%`);
  return { band: band.length, four: four.length, r };
}
console.log(`host=${HOST} entry=${entry} chunks=${chunks.length} servedItems=${served.length} tipItems=${tipItems.length}`);
const b = report(tipItems, 'TIP   ');
for (const t of ['gulf', 'nclex']) report(tipItems.filter((i) => (i.track || '') === t), 'TIP    ' + t);
if (!OFFLINE) {
  const s = report(served, 'SERVED');
  for (const t of ['gulf', 'nclex']) report(served.filter((i) => (i.track || '') === t), 'SERVED ' + t);
  console.log('served and tip agree on the band:', s.band === b.band);
}
