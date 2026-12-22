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
const RANK_BASELINE = path.join(path.dirname(new URL(import.meta.url).pathname), 'key-rank-baseline.json');

/* THE RANK RULE, on new items only.
 *
 * The ratio band is a proxy. The property is the rank: where the key's length sits among the four.
 * Measured 20 December 2026 on the served bank, 70.00% of the 2,100 four-distinct-length items put
 * the key at rank 3, counting rank 1 as the SHORTEST option - the key is the second-longest line on
 * the page. An item inside the band can still sit at rank 3, and the repairs so far have shown that
 * band work is not rank work.
 *
 * So the gate refuses a rank-3 or rank-4 key on items that first shipped at or after the batch named
 * in key-rank-baseline.json. The existing bank is exempt by batch age, not by section: 70% of it is
 * rank 3 and refusing it would block every build, but no section gets its own pass. Items already
 * published with the tell are carried in `pending_repair` as named debt with a count that may only
 * fall; an id that is not on that list is refused, and so is a list that has grown.
 */
const rankBase = JSON.parse(fs.readFileSync(RANK_BASELINE, 'utf8'));
const FIRST_GATED_BATCH = rankBase.first_gated_batch;
const PENDING = new Set(rankBase.pending_repair.ids);
const batchNumberOf = (file) => Number((String(file).match(/batch-(\d+)/) || [])[1] || 0);
/* Rank 1 is the shortest option: how many options are shorter than the key, plus one. */
const ascRank = (lengths, key) => 1 + lengths.filter((x) => x < key).length;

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

/* Rank analysis over the items that shipped at or after the first gated batch. Every gated item
   whose key is not at rank 1-2 is refused; the `pending_repair` list only labels which refusals are
   known debt from before this gate existed, and its count is a ratchet that may only fall. */
for (const r of rows) r.rank = ascRank(r.lengths, r.key);
const gated = rows.filter((r) => batchNumberOf(r.file) >= FIRST_GATED_BATCH);
const refused = gated.filter((r) => r.rank > 2);
const gatedOk = gated.filter((r) => r.rank <= 2);
const knownDebt = refused.filter((r) => PENDING.has(r.id));
const newViolations = refused.filter((r) => !PENDING.has(r.id));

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
    rankGate: {
      convention: 'rank 1 = shortest option',
      firstGatedBatch: FIRST_GATED_BATCH,
      gated: gated.length, atRank12: gatedOk.length,
      refused: refused.map((r) => ({ id: r.id, rank: r.rank, knownDebt: PENDING.has(r.id), lengths: r.lengths.join('/') })),
      pendingRatchet: rankBase.pending_repair.count,
    },
  }, null, 2));
} else {
  console.log(`key-ratio: ${rows.length} prose four-option item(s) from ${files.length} batch(es), band 1.00 +/- ${BAND}`);
  console.log(`  in band ${rows.length - out.length} (${((100 * (rows.length - out.length)) / rows.length).toFixed(1)}%), out ${out.length}, median ratio ${med.toFixed(3)}`);
  console.log(`  excluded as numeric-answer (out of scope): ${numeric.map((n) => `${n.id} ${n.ratio.toFixed(2)}`).join(', ') || 'none'}`);
  console.log(`  rank gate (rank 1 = shortest, batches ${FIRST_GATED_BATCH}+): ${gated.length} item(s) checked, ${gatedOk.length} at rank 1-2, ${refused.length} refused (${knownDebt.length} known debt, ${newViolations.length} new)`);
  if (refused.length) console.log(`  refused: ${refused.map((r) => `${r.id} rank ${r.rank}`).join(', ')}`);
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
/* MONOTONE. The count may hold or fall between publishes, never rise: the ratchet is lowered to the
   observed count as each publish lands, so the number that was measured is the number that has to be
   beaten. A ratchet left above the measurement lets the bank drift back up to it and nobody sees it. */
if (!flag('batches', null) && ratchet && out.length < ratchet.outOfBand) {
  console.log(`RATCHET: the count fell to ${out.length} from ${ratchet.outOfBand}. Lower outOfBand in scripts/key-ratio-baseline.json to ${out.length} so it cannot drift back up.`);
}

/* The rank rule. Self-tested first, so a check that has stopped looking at the data fails instead
   of reporting a clean run. */
const rankSelfTest = () => {
  const probe = (lengths, key) => ascRank(lengths, key);
  const cases = [
    { lengths: [80, 90, 85, 70], key: 85, want: 3 },
    { lengths: [80, 90, 85, 70], key: 80, want: 2 },
    { lengths: [80, 90, 85, 70], key: 70, want: 1 },
    { lengths: [80, 90, 85, 70], key: 90, want: 4 },
  ];
  for (const c of cases) {
    const got = probe(c.lengths, c.key);
    if (got !== c.want) {
      console.error(`FAIL: rank self-test: lengths ${c.lengths.join('/')} key ${c.key} read rank ${got}, expected ${c.want}`);
      process.exit(1);
    }
  }
  return true;
};
rankSelfTest();

/* THE PER-BATCH RANK CLAUSE IS RETIRED, 22 DECEMBER 2026. It refused any item from batch 139 or later
 * whose key sat at rank 3 or 4. The publish gate refuses a batch in which any one rank holds more than
 * 40% of the items, and the two cannot both hold above four items: at six items the balance rule allows
 * at most two per rank, and forbidding ranks 3 and 4 leaves room for four. So the clause was not a guard,
 * it was a ban on normal batches - and obeyed literally it drives every new item to ranks 1 and 2, which
 * is the opposite skew from the one the length-tell lane exists to close. The rule that replaces it is the
 * one in scripts/bank_tell_gate.py (the gate the publisher runs), applied to the batch the publish carries.
 *
 * The rank counts stay printed, because they are the trend a reader needs. What holds the bank steady
 * without the clause is the out-of-band ratchet above: the whole-bank count may only fall. That is a
 * measurement of the bank rather than a rule on each batch, so it cannot be satisfied by writing fewer
 * items, and it cannot be gamed by the shape of one publish. */
if (gated.length) {
  console.log(`rank report (no longer refused): ${gated.length} item(s) from batch ${FIRST_GATED_BATCH} or later - ${gatedOk.length} at rank 1-2, ${refused.length} at rank 3-4${knownDebt.length ? ` (${knownDebt.length} on the old repair list)` : ''}.`);
  if (refused.length) console.log(`  at rank 3-4: ${refused.map((r) => `${r.id} rank ${r.rank}`).join(', ')} - balanced batches need keys there; see scripts/bank_tell_gate.py`);
}
