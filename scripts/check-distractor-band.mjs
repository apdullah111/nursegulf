#!/usr/bin/env node
/**
 * Checks a practice-bank batch (or a range of batches) against the distractor band rule.
 *
 * Two things make the answer guessable without reading the stem:
 *
 *   the band rule   every option sits inside a percentage of the mean distractor length, so no
 *                   option announces itself by being conspicuously longer or shorter than the rest;
 *   unique longest  the correct option is strictly the longest of the four, which is the single
 *                   strongest shortcut in a multiple-choice bank.
 *
 * The rule is measured on trimmed character counts, because that is what a candidate scanning
 * four lines actually sees. Single-answer items only: a multiple-answer or matrix item has no one
 * key to be longest.
 *
 *   node scripts/check-distractor-band.mjs                     # every batch under public/bank
 *   node scripts/check-distractor-band.mjs --batches 106-114   # a range
 *   node scripts/check-distractor-band.mjs --batches 106 --pct 35 --target 40 --json
 *
 * Reports, per batch and per section: the item count, the unique-longest count and share, the
 * band-rule pass count and share, and the mean key-to-distractor length ratio. Then lists every
 * item that fails the band rule, with its ratio, so a rewrite has a work list.
 *
 * Exits 1 when a section's unique-longest share is above --target or its band pass rate is below
 * --band-min, so the check can gate a merge instead of being read and forgotten.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? dflt : args[i + 1];
};
const bankDir = flag('bank', BANK_INPUT);
const batchesArg = flag('batches', null);
const pct = Number(flag('pct', '35'));
const target = Number(flag('target', '40'));
const bandMin = Number(flag('band-min', '95'));
const json = args.includes('--json');

const files = fs
  .readdirSync(bankDir)
  .filter((f) => /^batch-\d+\.json$/.test(f))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

const wanted = (() => {
  if (!batchesArg) return files;
  const [from, to] = batchesArg.split('-').map(Number);
  const lo = from;
  const hi = to || from;
  return files.filter((f) => {
    const n = Number(f.match(/\d+/)[0]);
    return n >= lo && n <= hi;
  });
})();

const lengths = (item) => item.options.map((o) => String(o).trim().length);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

const rows = [];
const failures = [];
for (const file of wanted) {
  const doc = JSON.parse(fs.readFileSync(path.join(bankDir, file), 'utf8'));
  for (const item of doc.items || []) {
    if (item.item_type !== 'mcq') continue;
    if (!Array.isArray(item.options) || item.options.length < 2) continue;
    if (!Number.isInteger(item.correct_index)) continue;
    const L = lengths(item);
    const key = L[item.correct_index];
    const distractors = L.filter((_, i) => i !== item.correct_index);
    const dmean = mean(distractors);
    const ratio = dmean ? key / dmean : 1;
    const uniqueLongest = key > Math.max(...distractors);
    const inBand = dmean > 0 && L.every((x) => Math.abs(x - dmean) <= (pct / 100) * dmean);
    rows.push({ file, id: item.id, section: item.section, track: item.track, ratio, uniqueLongest, inBand });
    if (!inBand) failures.push({ file, id: item.id, section: item.section, key, dmean: Number(dmean.toFixed(1)), ratio: Number(ratio.toFixed(2)), lens: L.join('/') });
  }
}

const pctOf = (n, d) => (d ? ((100 * n) / d).toFixed(1) : '0.0');
const summarise = (list) => ({
  items: list.length,
  uniqueLongest: list.filter((r) => r.uniqueLongest).length,
  band: list.filter((r) => r.inBand).length,
  meanRatio: list.length ? list.reduce((a, r) => a + r.ratio, 0) / list.length : 0,
});

const bySection = new Map();
const byBatch = new Map();
for (const r of rows) {
  for (const [map, key] of [[bySection, `${r.track}/${r.section}`], [byBatch, r.file]]) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
}

const table = [...bySection.entries()]
  .map(([key, list]) => ({ key, ...summarise(list) }))
  .sort((a, b) => b.uniqueLongest / b.items - a.uniqueLongest / a.items || b.items - a.items);

const breaches = table.filter((s) => (100 * s.uniqueLongest) / s.items > target || (100 * s.band) / s.items < bandMin);

if (json) {
  console.log(JSON.stringify({ pct, target, bandMin, batches: wanted.length, total: summarise(rows), sections: table, batchesDetail: [...byBatch.entries()].map(([k, v]) => ({ batch: k, ...summarise(v) })), failures }, null, 2));
} else {
  console.log(`distractor band check: ${rows.length} single-answer items in ${wanted.length} batch(es), band +/-${pct}% of mean distractor length`);
  console.log(`total: unique-longest ${summarise(rows).uniqueLongest} (${pctOf(summarise(rows).uniqueLongest, rows.length)}%), band pass ${summarise(rows).band} (${pctOf(summarise(rows).band, rows.length)}%), mean key/distractor ratio ${summarise(rows).meanRatio.toFixed(2)}`);
  console.log('\nby section, worst first:');
  for (const s of table) {
    console.log(`  ${s.key.padEnd(30)} n=${String(s.items).padStart(3)}  unique-longest ${String(s.uniqueLongest).padStart(3)} = ${pctOf(s.uniqueLongest, s.items).padStart(5)}%  band pass ${String(s.band).padStart(3)} = ${pctOf(s.band, s.items).padStart(5)}%  mean ratio ${s.meanRatio.toFixed(2)}`);
  }
  console.log('\nby batch:');
  for (const [k, v] of [...byBatch.entries()].sort((a, b) => Number(a[0].match(/\d+/)[0]) - Number(b[0].match(/\d+/)[0]))) {
    const s = summarise(v);
    console.log(`  ${k.padEnd(16)} n=${String(s.items).padStart(3)}  unique-longest ${pctOf(s.uniqueLongest, s.items).padStart(5)}%  band pass ${pctOf(s.band, s.items).padStart(5)}%  mean ratio ${s.meanRatio.toFixed(2)}`);
  }
  if (failures.length) {
    console.log(`\n${failures.length} item(s) fail the band rule:`);
    for (const f of failures) console.log(`  ${f.file} ${f.id} [${f.section}] key=${f.key} meanDistractor=${f.dmean} ratio=${f.ratio} lengths=${f.lens}`);
  }
  if (breaches.length) {
    console.log('\nSECTIONS OVER TARGET:');
    for (const b of breaches) console.log(`  ${b.key}: unique-longest ${pctOf(b.uniqueLongest, b.items)}% (target ${target}%), band pass ${pctOf(b.band, b.items)}% (minimum ${bandMin}%)`);
  } else {
    console.log(`\nOK: every section is at or under ${target}% unique longest and at or above ${bandMin}% band pass.`);
  }
}

process.exit(breaches.length ? 1 : 0);
