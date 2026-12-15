#!/usr/bin/env node
/* Fails the build when two questions in the bank are the same question in different words.
 *
 * Why this exists: the bank is written by several lanes, and a lane that cannot see another lane's
 * question will write it again. On 10 December the guardian measured 31 groups of reworded items over
 * 69 items at 0.80 overlap - invisible to every check the build ran, because no check looked at stems.
 *
 * ONE MEASURE, NOT TWO. This used to report pairs and gate only same-collection ones; 15 December
 * showed why that is the wrong unit. Three transfusion stems - gulf-0069, gulf-0392, nclex-1057 -
 * score 0.864 and 0.905 as pairs and 0.783 between 0069 and 1057, so a pair count sees two edges
 * where a learner sees three near-identical questions, and cross-collection pairs were printed and
 * never gated at all. The unit is the FAMILY: stems are compared across the whole bank, collections
 * ignored, and connected families are what a nurse actually meets.
 *
 * What it measures: every stem normalised to lower case with punctuation AND DIGITS dropped (the
 * guardian's normalisation, so the two agree by construction), the Jaccard overlap of the two token
 * sets, a line at 0.80, and transitive union-find grouping over every pair at or above it. The line
 * stays at 0.80: it is not lowered to catch a pair a chain already catches.
 *
 * What it cannot catch, written down so a green build is never read as more than it is: a guard over
 * stems catches rewordings, not rewrites. The known example is the nclex-0118 / nclex-0854 /
 * nclex-1002 family, one three-part scenario written three ways, overlapping at 0.32 to 0.46 - under
 * any threshold that does not also drown the build in false pairs. A rewrite has to be found by
 * reading. Green here means "no family of stems is the same question twice".
 *
 * The ratchet: families that exist today are in scripts/duplicate-stems-baseline.json, each with the
 * generation sha it was measured on, the date, and what would resolve it. A family whose items are a
 * subset of a known family passes, so resolving or retiring an item is progress and never a failure.
 * A family with an item the baseline has never seen fails the build - that is a new duplicate.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

// The guard reads the BUILD'S INPUT, not public/bank: the batch files are stripped out of the
// published tree after every build (scripts/strip-bank-exports.mjs), so public/bank holds only
// index.json and notes.json in a normal checkout. Hardcoding public/bank here made the guard walk
// zero items and refuse with "walked 0 items, index.json declares 3324" - which is how the first CI
// run on 15 December went red at npm run build:site. scripts/bank-dir.mjs is the one place that
// decides where the input lives; this guard asks it instead of guessing.
import { BANK_INPUT, BANK_SERVED } from './bank-dir.mjs';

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

// Digits dropped and punctuation flattened: the guardian's normalisation, kept identical so the two
// measurements can be compared without a translation step.
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim().replace(/\s+/g, ' ');
const tokens = (s) => new Set(norm(s).split(' ').filter(Boolean));

const all = items.map((it) => ({ id: it.id, group: it.section || it.track || '?', stem: it.stem || '', t: tokens(it.stem) }));
const rows = all.filter((r) => r.stem && r.t.size >= 4);
// The blind spot, printed rather than hidden: an item whose stem is under four tokens can never be
// caught by this guard, so the list is on every build and its growth is visible. gulf-1592 ("What is
// myelomeningocele?", three tokens) was the one such item on 15 December 2026.
const shortStems = all.filter((r) => r.stem && r.t.size < 4);

const jaccard = (a, b) => {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
};

const parent = new Map();
const find = (x) => {
  if (!parent.has(x)) parent.set(x, x);
  while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); }
  return x;
};
const union = (a, b) => { const ra = find(a); const rb = find(b); if (ra !== rb) parent.set(ra, rb); };

const edges = [];
for (let i = 0; i < rows.length; i += 1) {
  const a = rows[i];
  for (let j = i + 1; j < rows.length; j += 1) {
    const b = rows[j];
    if (Math.min(a.t.size, b.t.size) / Math.max(a.t.size, b.t.size) < LINE) continue;
    const score = jaccard(a.t, b.t);
    if (score < LINE) continue;
    edges.push({ a: a.id, b: b.id, score: Number(score.toFixed(3)) });
    union(a.id, b.id);
  }
}

const byId = new Map(rows.map((r) => [r.id, r]));
const families = new Map();
for (const r of rows) {
  if (!parent.has(r.id)) continue;
  const root = find(r.id);
  if (!families.has(root)) families.set(root, []);
  families.get(root).push(r.id);
}
const fam = [...families.values()]
  .filter((ids) => ids.length > 1)
  .map((ids) => {
    const sorted = [...ids].sort();
    const inside = edges.filter((e) => sorted.includes(e.a) && sorted.includes(e.b));
    const groups = [...new Set(sorted.map((id) => byId.get(id).group))];
    return {
      ids: sorted,
      items: sorted.length,
      edges: inside.length,
      best: inside.reduce((m, e) => Math.max(m, e.score), 0),
      collections: groups,
    };
  })
  .sort((x, y) => y.items - x.items || x.ids[0].localeCompare(y.ids[0]));

const sha = (process.env.BANK_SHA || (() => {
  try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unrecorded'; }
})());

if (WRITE) {
  fs.writeFileSync(BASELINE, JSON.stringify({
    note: 'Duplicate-stem FAMILIES at 0.80 overlap that existed before this guard, measured with digits and punctuation dropped and collections pooled. This is a record of the debt, not a waiver: every family is printed on every build, a family whose items are a subset of a known one passes so resolving an item is progress, and any family with an item not here fails the build.',
    threshold: LINE,
    normalisation: 'lowercase, [a-z] runs only - digits and punctuation dropped',
    generation_sha: sha,
    measured: '2026-12-15',
    families: fam.map((f) => ({
      ids: f.ids,
      items: f.items,
      edges: f.edges,
      best: f.best,
      added: '2026-12-15',
      resolve: 'Rewrite one of the two, or retire it; the family shrinks on the commit that does and leaves this file when it is gone.',
    })),
  }, null, 2) + '\n');
  console.log(`duplicate stems: wrote ${fam.length} known famil(ies) over ${fam.reduce((n, f) => n + f.items, 0)} item(s) to ${BASELINE} at generation ${sha}`);
  process.exit(0);
}

const known = fs.existsSync(BASELINE)
  ? (JSON.parse(fs.readFileSync(BASELINE, 'utf8')).families || []).map((f) => new Set(f.ids || []))
  : [];
const isKnown = (ids) => known.some((k) => ids.every((id) => k.has(id)));

if (shortStems.length) {
  console.log(`duplicate stems: ${shortStems.length} stem(s) below the four-token floor, not comparable - an item here can never be caught by this guard:`);
  for (const r of shortStems) console.log(`  short ${r.t.size} token(s)  ${r.id}   (${r.group})  ${r.stem.slice(0, 90)}`);
}
console.log(`duplicate stems: ${rows.length} stems compared, ${edges.length} pair(s) at ${LINE}+, ${fam.length} famil(ies) over ${fam.reduce((n, f) => n + f.items, 0)} item(s); collections pooled, digits dropped`);

let fresh = 0;
for (const f of fam) {
  const tag = isKnown(f.ids) ? 'known' : 'NEW  ';
  if (tag === 'NEW  ') fresh += 1;
  console.log(`  ${tag} ${f.items} item(s), ${f.edges} edge(s), best ${f.best}: ${f.ids.join(' ')}   (${f.collections.join(' | ')})`);
}
if (fresh) {
  console.error(`GUARD FAILED: ${fresh} new duplicate-stem famil(ies) at ${LINE} or above.`);
  console.error('  Two questions that are the same sentence with substitutions are one question, whichever collection they sit in.');
  console.error('  Rewrite one of them, or - if they are genuinely different questions - say why in the commit that adds the family to ' + BASELINE + '.');
  process.exit(1);
}
