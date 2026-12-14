#!/usr/bin/env node
/* Fails the build when two questions in the same collection are the same question in different
 * words, and lists the cross-collection pairs for a person to judge.
 *
 * Why this exists: the bank is written by several lanes, and a lane that cannot see another lane's
 * question will write it again. On 12 December the guardian measured zero exact duplicate stems and
 * 31 groups of reworded ones at 0.80 overlap over 69 items - invisible to every check the build ran,
 * because no check looked at stems at all.
 *
 * What it measures: every stem normalised to lower case with punctuation and runs of whitespace
 * collapsed, numbers LEFT IN (the same calculation with different numbers is not the same question,
 * and stripping them would make "a 62-year-old" and "a 40-year-old" look identical), then the
 * Jaccard overlap of the two token sets. At 0.80 or above the two stems are the same sentence with
 * substitutions.
 *
 * What it cannot catch, written down here so a green build is never read as more than it is: a guard
 * over stems catches rewordings, not rewrites. The known example is the nclex-0118 / nclex-0854 /
 * nclex-1002 family, which is one three-part scenario written three ways and overlaps at 0.32 to
 * 0.46 - under any threshold that does not also drown the build in false pairs. A rewrite has to be
 * found by reading. Green here means "no two stems in a collection are the same sentence".
 *
 * Same-collection pairs at or above the line fail the build unless they are listed in
 * scripts/duplicate-stems-baseline.json, which holds the 31 groups found before the guard existed.
 * The baseline is a record, not a waiver: every one of them is printed on every build until it is
 * resolved, and a pair that is not in it fails the build on the run that introduces it.
 * Cross-collection pairs are printed and never fail: a gulf and an nclex item testing one rule is a
 * judgement call, and the list is what a person needs to make it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const DIR = BANK_INPUT;
const INDEX = path.join(BANK_SERVED, 'index.json');
const BASELINE = 'scripts/duplicate-stems-baseline.json';
const LINE = 0.80;
const WRITE = process.argv.includes('--write-baseline');

const files = fs.readdirSync(DIR).filter((f) => /^batch-.*\.json$/.test(f)).sort();
const items = [];
for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  for (const it of data.items || []) items.push(it);
}
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const declared = index?.summary?.items;
if (!Number.isInteger(declared) || items.length !== declared) {
  console.error(`GUARD FAILED: walked ${items.length} items, index.json declares ${Number.isInteger(declared) ? declared : 'nothing'}`);
  process.exit(1);
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const tokens = (s) => new Set(norm(s).split(' ').filter(Boolean));

const rows = items.map((it) => ({ id: it.id, group: it.section || it.track || '?', stem: it.stem || '', t: tokens(it.stem) }))
  .filter((r) => r.stem && r.t.size >= 4);

const jaccard = (a, b) => {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
};

const same = [];
const cross = [];
for (let i = 0; i < rows.length; i += 1) {
  const a = rows[i];
  for (let j = i + 1; j < rows.length; j += 1) {
    const b = rows[j];
    if (Math.min(a.t.size, b.t.size) / Math.max(a.t.size, b.t.size) < LINE) continue;
    const score = jaccard(a.t, b.t);
    if (score < LINE) continue;
    const pair = [a.id, b.id].sort();
    const rec = { pair, score: Number(score.toFixed(2)), a: a.id, b: b.id, group: a.group === b.group ? a.group : `${a.group} | ${b.group}` };
    if (a.group === b.group) same.push(rec); else cross.push(rec);
  }
}
const key = (r) => r.pair.join('+');
const known = fs.existsSync(BASELINE)
  ? new Set((JSON.parse(fs.readFileSync(BASELINE, 'utf8')).pairs || []).map((p) => (p.ids || p).join('+')))
  : new Set();

if (WRITE) {
  /* Each entry carries the date it was recorded and what would resolve it. A baseline that silently
     persists is a way of keeping a defect rather than tracking it: the date says how long it has been
     true, and the resolve line says what the next person has to do to take the pair out of this file. */
  const pairs = same.map((r) => ({
    ids: r.pair,
    score: r.score,
    added: '2026-12-12',
    resolve: 'Rewrite one of the two, or retire it; the pair leaves this file on the commit that does.',
  })).sort((a, b) => a.ids.join('+').localeCompare(b.ids.join('+')));
  fs.writeFileSync(BASELINE, JSON.stringify({
    note: 'Same-collection stem pairs at or above 0.80 that existed before scripts/check-duplicate-stems.mjs was added on 12 Dec 2026. This is a record of the debt, not a waiver: every pair here is printed on every build, and any pair not here fails the build.',
    threshold: LINE,
    pairs,
  }, null, 2) + '\n');
  console.log(`duplicate stems: wrote ${pairs.length} known pair(s) to ${BASELINE}`);
  process.exit(0);
}

console.log(`duplicate stems: ${rows.length} stems compared, ${same.length} same-collection pair(s) at ${LINE}+, ${cross.length} cross-collection pair(s) to judge`);
for (const r of same) {
  const tag = known.has(key(r)) ? 'known' : 'NEW  ';
  console.log(`  ${tag} ${r.score}  ${r.a}  ${r.b}   (${r.group})`);
}
for (const r of cross) console.log(`  judge ${r.score}  ${r.a}  ${r.b}   (${r.group})`);
const fresh = same.filter((r) => !known.has(key(r)));
if (fresh.length) {
  console.error(`GUARD FAILED: ${fresh.length} new same-collection duplicate stem pair(s) at ${LINE} or above.`);
  console.error('  Two questions in one collection that are the same sentence with substitutions are one question.');
  console.error('  Rewrite one of them, or - if they are genuinely different questions - say why in the commit that adds the pair to ' + BASELINE + '.');
  process.exit(1);
}
