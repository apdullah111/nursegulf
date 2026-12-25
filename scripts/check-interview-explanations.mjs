#!/usr/bin/env node
/* Guards the pairing between an interview item's key and the words printed under it.

   The practice bank stores one reason per wrong option, keyed by index, so its check can prove the
   pairing mechanically: a reason filed under the wrong index is visible in the data. The interview
   bank has a different shape. An item carries a single `why` that argues the whole question, so
   there is no index to compare and nothing in the data says which option the prose is defending.
   That is how an item can pass every check we have while its explanation argues for one option and
   its key marks another - the defect class that teaches the wrong thing and looks sourced.

   What this check can prove without reading for meaning:

     key-range      `correct` is an integer inside the option range, and there are at least two
                    options with no duplicate text.
     verdict        a sentence that delivers a verdict ("the correct answer is", "X is right",
                    "choose", "you should give") and names exactly one option must name the keyed
                    one. A verdict sentence naming a different option is a contradiction.
     negation       a sentence that negates and names exactly one option must not be naming the
                    keyed one: "not the 10 mg dose" where 10 mg is the key reads as the item
                    punishing its own answer.
     missing        `why` is a non-empty string.

   What it cannot prove, and this is most of the bank: an explanation that argues the clinical point
   without naming an option. On the 292 items as they stand it settles 1. So it is a guard, not a
   proof, and it prints the number it settled next to the number it looked at rather than reporting a
   clean bill for 291 items it never read.

   --near prints a ranked list of items whose keyed option shares fewer rare terms with the why than
   a distractor does. It is a reading aid with poor precision, and the measurement is recorded here so
   nobody mistakes it for a result: the top six of the 52 it produced were all false positives,
   because a well-written why quotes the wrong options in order to dismiss them. Do not wire it into
   a build.

   Usage: node scripts/check-interview-explanations.mjs [--json] [--bank PATH] [--near]
*/
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : process.argv[i + 1];
};
const BANK = arg('--bank', join(ROOT, 'public/interview/bank.json'));

const CUE = [
  /\b(correct|right|best)\s+answer\b/i,
  /\banswer\s+(is|would\s+be)\b/i,
  /\bis\s+(the\s+)?(correct|right|best)\b/i,
  /\b(choose|chose|pick|select|go\s+with|answer\s+with)\b/i,
  /\b(you\s+)?(should|would|must)\s+(give|do|receive|get|start|take|call|check)\b/i,
];
const NEG = /\b(not|never|rather\s+than|instead\s+of|wrong|incorrect|avoid|no)\b/i;

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'was', 'were', 'have', 'has', 'had', 'not', 'but', 'all', 'any', 'his', 'her', 'their', 'they', 'them', 'then', 'than', 'into', 'over', 'under', 'after', 'before', 'when', 'what', 'which', 'who', 'why', 'how', 'its', 'our', 'out', 'off', 'per', 'via', 'one', 'two', 'more', 'most', 'some', 'such', 'only', 'also', 'very', 'can', 'may', 'will', 'would', 'should', 'could', 'does', 'did', 'doing', 'being', 'been']);

const tokens = (s) => String(s || '')
  .toLowerCase()
  .replace(/[^a-z0-9\s.%/-]/g, ' ')
  .split(/\s+/)
  .filter(Boolean);

const significant = (s) => tokens(s).filter((t) => (t.length > 3 || /^\d/.test(t)) && !STOP.has(t));

const sentences = (s) => String(s || '').split(/(?<=[.?!;])\s+/).map((x) => x.trim()).filter(Boolean);

/* Which option a sentence names, if any. Two routes, because options are either doses and numbers or
   phrases:
     1. a number the sentence carries and only one option carries names that option outright;
     2. otherwise the option whose own significant tokens the sentence covers best, provided it
        beats the runner-up by a clear margin. A near-tie is reported as unnamed rather than guessed,
        which is what stops "Give 10 mg slowly" and "Give 5 mg slowly" both matching every sentence.
   Returns [] when the sentence names no option or more than one. */
function named(sentence, options) {
  const st = tokens(sentence);
  const have = new Set(st);
  const nums = new Set(st.filter((t) => /^\d/.test(t)));
  const numHits = [];
  options.forEach((opt, i) => {
    const on = tokens(opt).filter((t) => /^\d/.test(t));
    if (on.length && on.every((n) => nums.has(n))) numHits.push(i);
  });
  if (numHits.length === 1) return numHits;
  if (numHits.length > 1) return [];
  const scored = options.map((opt, i) => {
    const sig = significant(opt);
    if (sig.length < 2) return { i, c: 0 };
    return { i, c: sig.filter((t) => have.has(t)).length / sig.length };
  }).sort((a, b) => b.c - a.c);
  const best = scored[0];
  const runner = scored[1] ? scored[1].c : 0;
  if (!best || best.c < 0.6) return [];
  if (best.c - runner < 0.05) return [];
  return [best.i];
}

/* Negation has scope. "Wash with soap and water, do not scrub, and report immediately" names the
   keyed option and carries a "do not", and the two have nothing to do with each other. So a negation
   only counts when it sits next to the option it would negate: within five tokens before the option
   is first named, or as "is wrong" / "is not" within three tokens after it. */
function negates(sentence, optionText) {
  const st = tokens(sentence);
  const sig = significant(optionText);
  if (!sig.length) return false;
  let first = -1;
  st.forEach((t, i) => {
    if (first === -1 && (sig.includes(t) || (/^\d/.test(t) && tokens(optionText).includes(t)))) first = i;
  });
  if (first === -1) return false;
  const before = st.slice(Math.max(0, first - 5), first).join(' ');
  const after = st.slice(first + 1, first + 4).join(' ');
  return NEG.test(before) || /\b(wrong|incorrect)\b/.test(after) || /\b(is|are)\s+not\b/.test(after);
}

function inspect(item) {
  const problems = [];
  const options = Array.isArray(item.options) ? item.options.map((o) => String(o ?? '')) : [];
  const why = typeof item.why === 'string' ? item.why : '';

  if (!why.trim()) problems.push('missing: no explanation');
  if (options.length < 2) problems.push(`key-range: ${options.length} option(s)`);
  if (new Set(options.map((o) => o.trim().toLowerCase())).size !== options.length) problems.push('key-range: duplicate option text');
  if (!Number.isInteger(item.correct) || item.correct < 0 || item.correct >= options.length) {
    problems.push(`key-range: correct is ${JSON.stringify(item.correct)} of ${options.length} options`);
    return { problems, settled: false };
  }

  let settled = false;
  for (const s of sentences(why)) {
    const names = named(s, options);
    if (names.length !== 1) continue;
    const only = names[0];
    if (CUE.some((re) => re.test(s)) && !NEG.test(s)) {
      settled = true;
      if (only !== item.correct) problems.push(`verdict: names option ${only} as the answer, key is ${item.correct} - "${s.slice(0, 120)}"`);
    } else if (NEG.test(s)) {
      if (negates(s, options[only])) {
        settled = true;
        if (only === item.correct) problems.push(`negation: negates the keyed option ${only} - "${s.slice(0, 120)}"`);
      }
    }
  }
  return { problems, settled };
}

function run(bank) {
  const failures = [];
  const perBlock = new Map();
  let items = 0;
  let settled = 0;
  for (const c of bank.collections || []) {
    for (const it of c.items || []) {
      items += 1;
      const { problems, settled: s } = inspect(it);
      if (s) settled += 1;
      const row = perBlock.get(c.id) || { items: 0, settled: 0, bad: 0 };
      row.items += 1;
      if (s) row.settled += 1;
      if (problems.length) {
        row.bad += 1;
        for (const p of problems) failures.push(`${c.id}/${it.id}: ${p}`);
      }
      perBlock.set(c.id, row);
    }
  }
  return { items, settled, failures, perBlock };
}

/* The self-test plants each limb on its own, and controls that must stay quiet: a check that has
   never been seen to fail is a check nobody can trust. */
function selfTest() {
  const good = { id: 'ok', options: ['Give 10 mg slowly', 'Give 5 mg slowly', 'Withhold the dose', 'Call the prescriber'], correct: 0, why: 'The 10 mg dose is the one this protocol calls for, given slowly. The 5 mg dose is the paediatric weight band, withholding the dose leaves the patient untreated, and the prescriber does not need to be called for a routine dose.' };
  const verdict = { id: 'v', options: ['Give 10 mg slowly', 'Give 5 mg slowly', 'Withhold the dose', 'Call the prescriber'], correct: 0, why: 'Give 5 mg slowly is the correct answer here.' };
  const negation = { id: 'n', options: ['Give 10 mg slowly', 'Give 5 mg slowly', 'Withhold the dose', 'Call the prescriber'], correct: 0, why: 'It is not the 10 mg dose that is wanted at this weight.' };
  const farNegation = { id: 'f', options: ['Give 10 mg slowly', 'Give 5 mg slowly', 'Withhold the dose', 'Call the prescriber'], correct: 0, why: 'Give the 10 mg dose slowly and do not rush it.' };
  const control = { id: 'c', options: ['Give 10 mg slowly', 'Give 5 mg slowly', 'Withhold the dose', 'Call the prescriber'], correct: 0, why: 'The 5 mg dose is not the one to give; the 10 mg dose is correct, given slowly.' };
  const range = { id: 'r', options: ['a one', 'a two'], correct: 4, why: 'Something.' };
  const empty = { id: 'e', options: ['a one', 'a two'], correct: 0, why: '' };
  const want = [
    ['verdict fires', inspect(verdict).problems.some((p) => p.startsWith('verdict'))],
    ['negation fires', inspect(negation).problems.some((p) => p.startsWith('negation'))],
    ['range fires', inspect(range).problems.some((p) => p.startsWith('key-range'))],
    ['missing fires', inspect(empty).problems.some((p) => p.startsWith('missing'))],
    ['good stays quiet', inspect(good).problems.length === 0],
    ['dismissal stays quiet', inspect(control).problems.length === 0],
    ['unrelated negation stays quiet', inspect(farNegation).problems.length === 0],
  ];
  const bad = want.filter(([, ok]) => !ok).map(([name]) => name);
  if (bad.length) {
    console.error(`check-interview-explanations: self-test failed: ${bad.join(', ')}`);
    process.exit(1);
  }
  return want.length;
}

/* The hard limbs above only settle an item whose explanation names an option in words. Most of this
   bank's explanations argue the clinical point instead, so a hard-only check would go green on 291
   of 292 items having looked at nothing - the failure mode the practice-bank check warns about. So
   there is a second, softer limb that reads for which option the prose is closest to: every
   significant term in the why is weighted by how rare it is across the bank's options (a term every
   option carries says nothing), and each option is scored on the rare terms it shares with the why.
   An item whose keyed option scores below a distractor is not proof of a contradiction, so it is
   reported as a suspect for a human to read, never as a failure. */
function suspects(bank) {
  const df = new Map();
  const opts = [];
  for (const c of bank.collections || []) {
    for (const it of c.items || []) {
      const o = (it.options || []).map((x) => String(x ?? ''));
      opts.push(o);
      for (const term of new Set(o.flatMap(significant))) df.set(term, (df.get(term) || 0) + 1);
    }
  }
  const N = Math.max(1, opts.length);
  const idf = (t) => Math.log(1 + N / (1 + (df.get(t) || 0)));
  const out = [];
  for (const c of bank.collections || []) {
    for (const it of c.items || []) {
      const options = (it.options || []).map((x) => String(x ?? ''));
      if (!Number.isInteger(it.correct) || it.correct < 0 || it.correct >= options.length) continue;
      const whyTerms = [...new Set(significant(it.why))];
      const score = options.map((opt) => {
        const set = new Set(significant(opt));
        const shared = whyTerms.filter((t) => set.has(t));
        return shared.reduce((a, t) => a + idf(t), 0) / Math.sqrt(Math.max(1, set.size));
      });
      const keyed = score[it.correct];
      let best = -1;
      let bestScore = 0;
      score.forEach((v, i) => { if (i !== it.correct && v > bestScore) { bestScore = v; best = i; } });
      if (bestScore > 0 && keyed < bestScore * 0.9) {
        out.push({ id: `${c.id}/${it.id}`, key: it.correct, rival: best, keyed: +keyed.toFixed(3), rivalScore: +bestScore.toFixed(3) });
      }
    }
  }
  return out.sort((a, b) => (a.keyed - a.rivalScore) - (b.keyed - b.rivalScore));
}

const limbs = selfTest();
const bank = JSON.parse(readFileSync(BANK, 'utf8'));
const { items, settled, failures, perBlock } = run(bank);
const soft = suspects(bank);
const blocks = [...perBlock.entries()].sort((a, b) => a[0].localeCompare(b[0]));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ok: failures.length === 0, items, settled, limbs, failures, blocks: Object.fromEntries(blocks) }, null, 1));
} else {
  const pad = (s, n) => String(s).padEnd(n);
  console.log(pad('block', 22) + pad('items', 7) + pad('settled', 9) + 'contradictions');
  for (const [id, r] of blocks) console.log(pad(id, 22) + pad(r.items, 7) + pad(r.settled, 9) + r.bad);
  console.log(pad('TOTAL', 22) + pad(items, 7) + pad(settled, 9) + failures.length);
  console.log(`self-test: ${limbs}/${limbs} limbs fire on planted data and stay quiet on the controls`);
  if (process.argv.includes('--near')) {
    console.log(`\nnear matches, a reading aid and not a result: ${soft.length}`);
    for (const r of soft.slice(0, 25)) console.log(`  ${r.id}  key ${r.key} scored ${r.keyed}, option ${r.rival} scored ${r.rivalScore}`);
  }
  if (failures.length) {
    console.log(`\nFAIL: ${failures.length} contradiction(s)`);
    for (const f of failures.slice(0, 40)) console.log('  ' + f);
    if (failures.length > 40) console.log(`  ... and ${failures.length - 40} more`);
  } else {
    console.log(`\nOK: no explanation contradicts its key in the ${settled} item(s) this check can settle, of ${items}.`);
  }
}
process.exit(failures.length ? 1 : 0);
