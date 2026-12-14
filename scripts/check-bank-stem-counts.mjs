#!/usr/bin/env node
// Fails the build when a highlight or bowtie stem does not say how many answers it wants.
//
// Why these two formats and not sata: "Select all that apply" is the NCLEX convention and
// withholding the count is the point of it - on the real exam, not knowing how many answers
// there are is part of what is being tested, so sata is exempt by name and this check does
// not look at it. Highlight and bowtie are NurseGulf's own interactions rather than an exam
// format, and nothing about them is served by hiding the count: a learner who highlights two
// of three and is marked wholly wrong has been tested on guessing, not on nursing.
//
// A count phrase means the number next to the thing being counted - "the three findings",
// "two parameters to monitor", "select the three statements". A bare digit elsewhere in the
// stem does not count: the first version of this rule matched the "3" in "3+ pitting oedema"
// and passed an item whose stem named no number at all.
//
// Same guards as check-option-positions.mjs, for the same reason: the population walked must
// equal the count index.json declares, every format index.json counts must appear here, and
// the self-test plants real bank items rather than objects written to match this script.
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const DIR = BANK_INPUT;
const INDEX = path.join(BANK_SERVED, 'index.json');

const WORDS = { 1: ['one', '1'], 2: ['two', '2'], 3: ['three', '3'], 4: ['four', '4'], 5: ['five', '5'], 6: ['six', '6'], 7: ['seven', '7'], 8: ['eight', '8'] };
const NOUNS = 'findings?|observations?|statements?|steps?|actions?|parameters?|conditions?|complications?|problems?|signs?|choices?|practices?|breaks?|answers?|items?|entries|measures?|readings?|behaviours?|behaviors?|mistakes?|errors?|risks?|causes?|features?|tasks?|things?';

function namesCount(stem, n) {
  const forms = WORDS[n];
  if (!forms) return false;
  const num = '(?:' + forms.join('|') + ')';
  const rx = new RegExp('\\b' + num + '\\s+(?:[\\w-]+[\\s-]+){0,3}(?:' + NOUNS + ')\\b', 'i');
  return rx.test(stem || '');
}

function keyOf(it) {
  const ci = it.correct_indices ?? it.correctIndices ?? [];
  const one = Number.isInteger(it.correct_index) ? it.correct_index : (Number.isInteger(it.correctIndex) ? it.correctIndex : null);
  return [...new Set([...ci, ...(one === null ? [] : [one])])].sort((a, b) => a - b);
}

function bucketCounts(it) {
  const rows = it?.interaction?.rows;
  if (!Array.isArray(rows) || !rows.length) return null;
  const out = rows.map((r) => (r.correct_indices || []).length);
  return out.every((c) => c === out[0]) ? { each: out[0], buckets: rows.length } : { each: null, buckets: rows.length };
}

function judge(it) {
  const t = it.item_type || it.itemType;
  if (t === 'highlight') {
    const key = keyOf(it);
    if (key.length < 2) return { checked: false, why: 'single-answer highlight' };
    return { checked: true, want: key.length, ok: namesCount(it.stem, key.length) };
  }
  if (t === 'bowtie') {
    const b = bucketCounts(it);
    if (!b || b.each === null) return { checked: true, want: null, ok: false };
    return { checked: true, want: b.each, ok: namesCount(it.stem, b.each) };
  }
  return { checked: false, why: 'exempt' };
}

function selfTest(items) {
  const hl = items.find((it) => it.item_type === 'highlight' && keyOf(it).length >= 2 && namesCount(it.stem, keyOf(it).length));
  const bt = items.find((it) => it.item_type === 'bowtie' && (bucketCounts(it)?.each ?? 0) >= 2 && namesCount(it.stem, bucketCounts(it).each));
  if (!hl || !bt) {
    console.error('self-test failed: no real bank highlight and bowtie item that name their count to plant');
    process.exit(1);
  }
  const stripped = (it) => {
    const copy = JSON.parse(JSON.stringify(it));
    const n = copy.item_type === 'bowtie' ? bucketCounts(copy).each : keyOf(copy).length;
    copy.stem = copy.stem.replace(new RegExp('\\b(?:' + WORDS[n].join('|') + ')\\b', 'gi'), 'several');
    return copy;
  };
  const cases = [
    ['real highlight with its count removed', stripped(hl), false],
    ['real highlight as shipped', hl, true],
    ['real bowtie with its count removed', stripped(bt), false],
    ['real bowtie as shipped', bt, true],
  ];
  const failed = [];
  for (const [name, it, want] of cases) {
    const got = judge(it).ok;
    if (got !== want) failed.push(`${name}: expected ${want ? 'named' : 'unnamed'}, got ${got ? 'named' : 'unnamed'}`);
  }
  if (failed.length) {
    console.error('self-test failed:');
    for (const f of failed) console.error('  - ' + f);
    process.exit(1);
  }
  return cases.length;
}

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

const byType = {};
for (const it of items) byType[it.item_type] = (byType[it.item_type] || 0) + 1;
const declaredTypes = {};
for (const track of Object.values(index.types || {})) for (const [t, c] of Object.entries(track || {})) declaredTypes[t] = (declaredTypes[t] || 0) + c;
const gaps = Object.entries(declaredTypes).filter(([t, c]) => (byType[t] || 0) !== c).map(([t, c]) => `${t}: index.json ${c}, walked ${byType[t] || 0}`);
if (gaps.length) {
  console.error('GUARD FAILED: a format is missing from this check:');
  for (const g of gaps) console.error('  - ' + g);
  process.exit(1);
}

const tested = selfTest(items);
const failing = [];
const tally = { highlight: [0, 0], bowtie: [0, 0], single: 0, sata: 0 };
for (const it of items) {
  const j = judge(it);
  if (!j.checked) {
    if ((it.item_type === 'highlight')) tally.single += 1;
    if (it.item_type === 'sata') tally.sata += 1;
    continue;
  }
  const t = it.item_type;
  tally[t][0] += 1;
  if (j.ok) tally[t][1] += 1;
  else failing.push({ id: it['id'], type: t, want: j.want });
}

console.log(`stem counts: ${items.length} items, self-test ${tested}/${tested}`);
for (const t of ['highlight', 'bowtie']) {
  const [n, ok] = tally[t];
  console.log(`${t.padEnd(10)} ${ok}/${n} name the count they want${ok === n ? '' : '  FAIL'}`);
}
console.log(`sata       exempt by name: the NCLEX select-all convention (${tally.sata} items)`);
console.log(`highlight  ${tally.single} single-answer item(s) not covered by the multi-select rule`);
if (failing.length) {
  console.error(`\nSTEM COUNTS: ${failing.length} item(s) do not say how many answers they want:`);
  for (const f of failing) console.error(`  - ${f.id} (${f.type}${f.want === null ? ', buckets disagree' : `, ${f.want} to pick`})`);
  process.exit(1);
}
console.log('\nOK: every highlight and bowtie stem says how many answers it wants.');
