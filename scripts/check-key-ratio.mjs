#!/usr/bin/env node
/* The key-to-distractor length ratio gate.
 *
 * WHY
 * The bank's rank tell is not a coincidence of prose: the key is systematically about 11% longer
 * than the mean of its distractors, in every one of the thirteen sections. Measured 18 December
 * 2026 over the 2,670 prose four-option items: median ratio 1.12, and 1,121 of them (42.0%) sit
 * outside 1.00 +/- 0.15. The rank the reader meets is only where that fact shows up.
 *
 * THE RULE
 *   ratio = length of the keyed option / mean length of the other three options
 *   band  = 1.00 +/- 0.15, fixed. Inside 0.15 the key's length carries no information, so ranking
 *           by length cannot beat guessing; outside it the rank is predictable from the stem alone.
 *           A band widened until the bank passes would describe the bank instead of setting a
 *           standard.
 *
 * The repair this gate asks for is always the same: raise the DISTRACTORS to full plausible
 * sentences. Moving the key cannot help, because an item whose key is third-longest but still 30%
 * longer than its distractors fails the same way.
 *
 * OUT OF SCOPE, NAMED RATHER THAN SILENT
 * Five items answer with numbers (gulf-0228, gulf-1445, nclex-0264, nclex-0265, gulf-0427). A
 * character ratio measures digits, not words, so they are excluded by id and counted separately in
 * the report. They must never be folded into a pass or a fail.
 *
 *   node scripts/check-key-ratio.mjs                    # whole bank, against the ratchet
 *   node scripts/check-key-ratio.mjs --batches 137      # only these batches; every item must be in band
 *   node scripts/check-key-ratio.mjs --over 1.30        # print the repair work list, worst first
 *   node scripts/check-key-ratio.mjs --json
 *
 * Exits 1 when a batch under test has any prose item outside the band, or when the whole bank's
 * out-of-band count rises above the stored ratchet (scripts/key-ratio-baseline.json). The ratchet
 * is lowered by hand when a repair lands, never raised to make a build pass.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT } from './bank-dir.mjs';

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? dflt : args[i + 1];
};
const has = (name) => args.includes('--' + name);

const BAND = 0.15;
const BASELINE = path.join(path.dirname(new URL(import.meta.url).pathname), 'key-ratio-baseline.json');

/* Items whose options are numbers. Named here so the exclusion is auditable. */
export const NUMERIC_ANSWER = new Set([
  'gulf-0228', 'gulf-1445', 'nclex-0264', 'nclex-0265', 'gulf-0427',
]);

const files = (() => {
  const batches = flag('batches', null);
  const all = fs.readdirSync(BANK_INPUT).filter((f) => /^batch-\d+\.json$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  if (!batches) return all;
  const wanted = batches.split(',').flatMap((part) => {
    const [from, to] = part.split('-').map(Number);
    return all.filter((f) => { const n = Number(f.match(/\d+/)[0]); return n >= from && n <= (to || from); });
  });
  return [...new Set(wanted)];
})();

const rows = [];
const numeric = [];
for (const file of files) {
  const doc = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, file), 'utf8'));
  for (const item of doc.items || []) {
    if ((item.item_type || 'mcq') !== 'mcq') continue;
    const opts = item.options || [];
    if (opts.length !== 4 || !Number.isInteger(item.correct_index)) continue;
    const L = opts.map((o) => String(o).trim().length);
    const key = L[item.correct_index];
    const dist = L.filter((_, i) => i !== item.correct_index);
    const dmean = dist.reduce((a, b) => a + b, 0) / dist.length;
    const ratio = dmean ? key / dmean : Infinity;
    const row = {
      file, id: item.id, track: item.track, section: item.section,
      key, dmean: Number(dmean.toFixed(1)), ratio: Number(ratio.toFixed(4)),
      inBand: Math.abs(ratio - 1) <= BAND,
      distractorLongest: Math.max(...dist) > key,
      lengths: L,
    };
    if (NUMERIC_ANSWER.has(item.id)) numeric.push(row); else rows.push(row);
  }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const ratios = rows.map((r) => r.ratio);
const out = rows.filter((r) => !r.inBand);
const med = median(ratios);

const bySection = new Map();
for (const r of rows) {
  const k = `${r.track}/${r.section}`;
  if (!bySection.has(k)) bySection.set(k, []);
  bySection.get(k).push(r);
}
const sectionTable = [...bySection.entries()].map(([k, list]) => ({
  section: k,
  items: list.length,
  median: Number(median(list.map((r) => r.ratio)).toFixed(3)),
  outOfBand: list.filter((r) => !r.inBand).length,
})).sort((a, b) => b.median - a.median);

const overFlag = Number(flag('over', '0'));
const worklist = overFlag ? rows.filter((r) => r.ratio > overFlag).sort((a, b) => b.ratio - a.ratio) : [];

let ratchet = null;
try { ratchet = JSON.parse(fs.readFileSync(BASELINE, 'utf8')); } catch { ratchet = null; }

const json = has('json');
if (json) {
  console.log(JSON.stringify({
    files, band: BAND, items: rows.length, numericExcluded: numeric.map((n) => ({ id: n.id, ratio: n.ratio })),
    inBand: rows.length - out.length, outOfBand: out.length,
    share: Number(((100 * (rows.length - out.length)) / rows.length).toFixed(1)),
    median: Number(med.toFixed(4)), sections: sectionTable,
    over: overFlag || null, worklist: worklist.map((r) => ({ id: r.id, ratio: r.ratio, key: r.key, dmean: r.dmean, lengths: r.lengths, distractorLongest: r.distractorLongest })),
    ratchet,
  }, null, 2));
} else {
  console.log(`key-ratio: ${rows.length} prose four-option item(s) from ${files.length} batch(es), band 1.00 +/- ${BAND}`);
  console.log(`  in band ${rows.length - out.length} (${((100 * (rows.length - out.length)) / rows.length).toFixed(1)}%), out ${out.length}, median ratio ${med.toFixed(3)}`);
  console.log(`  excluded as numeric-answer (out of scope): ${numeric.map((n) => `${n.id} ${n.ratio.toFixed(2)}`).join(', ') || 'none'}`);
  if (sectionTable.length > 1) {
    console.log('\n  by section, worst median first:');
    for (const s of sectionTable) console.log(`    ${s.section.padEnd(34)} n=${String(s.items).padStart(4)} median ${s.median.toFixed(3)} out ${s.outOfBand}`);
  }
  if (worklist.length) {
    console.log(`\n  ${worklist.length} item(s) above ratio ${overFlag}, worst first:`);
    for (const r of worklist) console.log(`    ${r.id} ${r.ratio.toFixed(2)} key=${r.key} meanDistractor=${r.dmean} lengths=${r.lengths.join('/')}${r.distractorLongest ? '  [a distractor is already longest]' : ''}`);
  }
}

/* Fail conditions. A batch under test must be clean; the whole bank must not get worse. */
const badInBatches = flag('batches', null) ? out : [];
if (badInBatches.length) {
  console.error(`\nFAIL: ${badInBatches.length} item(s) in the batches under test are outside 1.00 +/- ${BAND}:`);
  for (const r of badInBatches.slice(0, 40)) console.error(`  ${r.file} ${r.id} ratio=${r.ratio.toFixed(2)} key=${r.key} meanDistractor=${r.dmean} lengths=${r.lengths.join('/')}`);
  process.exit(1);
}
if (!flag('batches', null) && ratchet && out.length > ratchet.outOfBand) {
  console.error(`\nFAIL: out-of-band count ${out.length} is above the ratchet ${ratchet.outOfBand} (set ${ratchet.at}). Lower the ratchet when a repair lands; never raise it to pass.`);
  process.exit(1);
}
if (!flag('batches', null)) console.log(`\nOK: out-of-band count ${out.length} is at or below the ratchet ${ratchet ? ratchet.outOfBand : '(none stored)'}.`);
