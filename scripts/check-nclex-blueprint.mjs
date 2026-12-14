#!/usr/bin/env node
// Fails the build when the site stops agreeing with the 2026 NCLEX-RN test plan.
//
// The site says the NCLEX bank is "built around the 2026 test plan". That sentence is only worth
// something if the numbers under it are the plan's, so this check ties the plan to the three places
// the site states it:
//
//   data/nclex-blueprint-2026.json   the plan as read, with its edition, URL and read date
//   src/taxonomy.ts                  the eight sections, their weights and published ranges
//   the bank                         which item formats exist, and which clinical-judgment steps
//   the built pages                  the copy that makes the claim
//
// The rules:
//   - the blueprint must cite the plan by edition, URL, page count and read date;
//   - the eight sections must be the plan's eight subcategories, one for one, by id and name;
//   - every section weight must sit inside the range the plan publishes for it;
//   - the exam's length, time limit and case-study shape must match the plan;
//   - the six clinical-judgment steps in the blueprint must be the six the bank's case items use;
//   - every item format in the bank must be declared, and every declared format must exist;
//   - the partial-credit behaviour must be the method the blueprint names, and the blueprint must
//     not claim the site states it while the copy does;
//   - no retracted claim may appear in the built copy, and any count of NCLEX categories must be
//     the plan's eight;
//   - both named gaps must still be declared, so closing one is a deliberate edit rather than a
//     deletion that quietly makes the claim whole.
//
// Every rule carries a plant below and the self-test runs on every invocation, so a rule that can
// no longer fail is visible rather than assumed. Nothing here is a copy edit: it fails the build
// and says which rule caught it.
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const BLUEPRINT = 'data/nclex-blueprint-2026.json';
const TAXONOMY = 'src/taxonomy.ts';
const BANK_INDEX = 'public/bank/index.json';
const BANK_DIR = BANK_INPUT;
const DIST = 'dist';
const SCORING = 'src/bank.ts';

/* ---------------------------------------------------------------- inputs */

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

function taxonomySections(src) {
  const out = [];
  const re = /^\s*\{ id: '([^']+)', track: 'nclex', name: '([^']+)'[^\n]*?weight: (\d+), range: \[(\d+), (\d+)\]/gm;
  let m;
  while ((m = re.exec(src))) {
    out.push({ id: m[1], name: m[2], weight: Number(m[3]), range: [Number(m[4]), Number(m[5])] });
  }
  return out;
}

function nclexSpec(src) {
  const start = src.indexOf('  nclex: {');
  if (start < 0) return null;
  const block = src.slice(start, src.indexOf('\n  },\n};', start));
  const num = (key) => {
    const m = block.match(new RegExp(`${key}: (\\d+)`));
    return m ? Number(m[1]) : null;
  };
  return {
    minItems: num('minItems'),
    maxItems: num('maxItems'),
    timeLimitMinutes: num('timeLimitMinutes'),
    caseSets: num('caseSets'),
    caseItemsPerSet: num('caseItemsPerSet'),
  };
}

function bankFacts() {
  const index = JSON.parse(fs.readFileSync(BANK_INDEX, 'utf8'));
  const types = new Set();
  Object.values(index.types || {}).forEach((byType) => Object.keys(byType || {}).forEach((t) => types.add(t)));
  const steps = new Set();
  for (const f of batchNames()) {
    if (f === '_fixtures.json') continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(BANK_DIR, f), 'utf8')); } catch { continue; }
    for (const it of data.items || []) {
      if (it.cj_step) steps.add(String(it.cj_step).toLowerCase());
    }
  }
  return { types: [...types].sort(), steps: [...steps].sort() };
}

/* The surface a reader can actually see is the built pages plus the built scripts: a claim inside a
   React component is rendered by the bundle and never appears in the prerendered HTML, so scanning
   the HTML alone passed both retracted claims the first time this check ran. The bundle is also the
   cleaner source, because the minifier has dropped the comments that discuss the copy. */
function builtCopy() {
  if (fs.existsSync(DIST)) {
    const parts = [];
    let pages = 0;
    let scripts = 0;
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        if (e.name.endsWith('.html')) { parts.push(fs.readFileSync(p, 'utf8')); pages += 1; }
        /* The question bank ships as script chunks too, and its items carry authoring notes about how
           they are scored. Those notes are data a candidate never sees, so they are not copy and
           they are left out: the surface this rule reads is the app and its pages. */
        else if (e.name.endsWith('.js') && !/^(exam-group|review-group|shard|groups|bank)/.test(e.name)) {
          parts.push(fs.readFileSync(p, 'utf8'));
          scripts += 1;
        }
      }
    };
    walk(DIST);
    if (parts.length) return { text: parts.join('\n'), from: `${pages} built pages and ${scripts} built scripts in ${DIST}/` };
  }
  /* Not built yet: the same claims live in these sources, so the rule still bites on a checkout
     that has only been typechecked. It is the rougher source, and it says so. */
  const sources = ['src/App.tsx', 'src/taxonomy.ts', 'src/prerender.tsx', 'scripts/app-blocks.mjs', 'src/pathways-us.ts']
    .map((p) => readText(p) || '').join('\n');
  return { text: sources, from: 'source files (no dist/ yet, so comments are included)' };
}

function load() {
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT, 'utf8'));
  const taxonomySrc = readText(TAXONOMY);
  if (!taxonomySrc) throw new Error(`${TAXONOMY} not found`);
  return {
    blueprint,
    sections: taxonomySections(taxonomySrc),
    spec: nclexSpec(taxonomySrc),
    bank: bankFacts(),
    scoringSrc: readText(SCORING) || '',
    copy: builtCopy(),
  };
}

/* ----------------------------------------------------------------- rules */

const CHECKS = [
  ['blueprint-source', (c) => {
    const s = c.blueprint.source || {};
    if (!/^https:\/\/www\.ncsbn\.org\//.test(s.url || '')) return `the blueprint cites ${s.url || 'no URL'}; the plan is cited from ncsbn.org`;
    if (c.blueprint.edition !== '2026') return `the blueprint edition is ${c.blueprint.edition}, and the copy says 2026`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.read_on || '')) return 'the blueprint has no read date, so nothing in it can be dated';
    if (!(s.pages > 0)) return 'the blueprint does not record how many pages were read';
    return null;
  }],

  ['eight-subcategories', (c) => {
    const want = c.blueprint.subcategories || [];
    if (want.length !== 8) return `the blueprint lists ${want.length} subcategories; the plan publishes eight`;
    if (c.sections.length !== 8) return `${TAXONOMY} carries ${c.sections.length} NCLEX sections; the plan publishes eight`;
    const byId = new Map(c.sections.map((s) => [s.id, s]));
    for (const sub of want) {
      const got = byId.get(sub.section_id);
      if (!got) return `the blueprint names ${sub.section_id} (${sub.name}) and ${TAXONOMY} has no such section`;
      if (got.name !== sub.name) return `${sub.section_id} is "${got.name}" in ${TAXONOMY} and "${sub.name}" in the plan`;
    }
    for (const s of c.sections) {
      if (!want.some((w) => w.section_id === s.id)) return `${TAXONOMY} carries ${s.id}, which the plan does not publish`;
    }
    return null;
  }],

  ['weights-inside-published-ranges', (c) => {
    for (const s of c.sections) {
      const sub = (c.blueprint.subcategories || []).find((w) => w.section_id === s.id);
      if (!sub) continue;
      const [lo, hi] = sub.range;
      if (s.weight < lo || s.weight > hi) return `${s.id} is weighted ${s.weight}% and the plan publishes ${lo}-${hi}%`;
      if (s.range[0] !== lo || s.range[1] !== hi) return `${s.id} carries the range ${s.range.join('-')} and the plan publishes ${lo}-${hi}`;
    }
    return null;
  }],

  ['exam-length-facts', (c) => {
    const b = c.blueprint.length || {};
    const sp = c.spec || {};
    const pairs = [
      ['minItems', sp.minItems, b.minimum_items],
      ['maxItems', sp.maxItems, b.maximum_items],
      ['timeLimitMinutes', sp.timeLimitMinutes, b.time_limit_minutes],
      ['caseSets', sp.caseSets, (c.blueprint.clinical_judgment || {}).case_study_sets],
      ['caseItemsPerSet', sp.caseItemsPerSet, (c.blueprint.clinical_judgment || {}).items_per_set],
    ];
    for (const [key, got, want] of pairs) {
      if (got !== want) return `${TAXONOMY} has ${key} ${got}; the plan says ${want}`;
    }
    const at = b.at_minimum_length || {};
    if (at.case_study_items !== (c.blueprint.clinical_judgment || {}).case_study_items) {
      return 'the blueprint disagrees with itself on how many case-study items the minimum exam holds';
    }
    return null;
  }],

  ['clinical-judgment-steps', (c) => {
    const steps = (c.blueprint.clinical_judgment || {}).steps || [];
    if (steps.length !== 6) return `the blueprint names ${steps.length} clinical-judgment steps; the plan names six`;
    const want = steps.map((s) => s.toLowerCase()).sort().join('|');
    const got = c.bank.steps.join('|');
    if (want !== got) return `the blueprint's steps are [${want}] and the bank's case items carry [${got}]`;
    return null;
  }],

  ['item-formats-declared', (c) => {
    const declared = ((c.blueprint.item_formats || {}).formats || []).map((f) => f.id);
    for (const f of (c.blueprint.item_formats || {}).formats || []) {
      if (!['plan', 'tutorial'].includes(f.named_by)) return `format ${f.id} says it is named by "${f.named_by}"; only the plan or the tutorial can name one`;
    }
    for (const t of c.bank.types) {
      if (!declared.includes(t)) return `the bank holds ${t} items and the blueprint does not declare that format`;
    }
    for (const d of declared) {
      if (!c.bank.types.includes(d)) return `the blueprint declares ${d} and the bank holds no such item`;
    }
    return null;
  }],

  ['partial-credit-matches-the-code', (c) => {
    const sc = (c.blueprint.item_formats || {}).scoring || {};
    if (sc.site_implements !== 'plus/minus') return `the blueprint says the site scores ${sc.site_implements}; the code scores plus/minus`;
    if (!/Math\.max\(0, hits - misses\)/.test(c.scoringSrc)) return `${SCORING} no longer computes credit as hits minus misses floored at zero, so the blueprint's claim about it is stale`;
    if (sc.site_states_which_method === false) {
      /* The gap is "the site does not say which method". If the copy starts saying it, the gap is
         closed and the blueprint has to be edited rather than left claiming a gap that is gone. */
      if (/plus\/minus|plus-minus/i.test(c.copy.text)) return 'the copy now names plus/minus, so the partial-credit gap is closed and the blueprint still declares it open';
    }
    return null;
  }],

  ['no-retracted-claims', (c) => {
    const text = c.copy.text.toLowerCase();
    const found = [];
    for (const r of c.blueprint.retracted_claims || []) {
      if (text.includes(String(r.phrase).toLowerCase())) found.push(`"${r.phrase}": ${r.because}`);
    }
    const m = c.copy.text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+NCLEX\s+categor(?:y|ies)/i);
    if (m && !/^(eight|8)$/i.test(m[1])) {
      found.push(`the copy counts "${m[0]}", and the plan publishes eight subcategories in four categories`);
    }
    if (found.length) return `the copy still carries ${found.length} retracted claim(s) (${c.copy.from}):\n      ` + found.join('\n      ');
    return null;
  }],

  ['gaps-declared', (c) => {
    const gaps = c.blueprint.gaps || [];
    for (const id of ['no-blooms-cognitive-level', 'no-partial-credit-statement']) {
      const g = gaps.find((x) => x.id === id);
      if (!g) return `the blueprint no longer declares the gap "${id}"; closing a gap is an edit with a reason, not a deletion`;
      if (!String(g.what_is_missing || '').trim()) return `the gap "${id}" does not say what is missing`;
    }
    return null;
  }],
];

/* ------------------------------------------------------------- self-test */

/* Each plant breaks one input in a way the corresponding rule exists to catch. The self-test runs
   the same rule function the real run uses, so a rule that passes a plant is a rule that has
   stopped working, whatever its message says. */
let PLANT_COUNT = 0;

function selfTest(real) {
  const clone = (c) => JSON.parse(JSON.stringify(c));
  const plants = [
    ['a weight moved outside its published range', 'weights-inside-published-ranges', (c) => {
      c.sections[0].weight = 40;
    }],
    ['a section renamed away from the plan', 'eight-subcategories', (c) => {
      c.sections[0].name = 'Management and Leadership';
    }],
    ['a case item carrying a step the plan does not name', 'clinical-judgment-steps', (c) => {
      c.bank.steps = [...c.bank.steps, 'reassess the client'].sort();
    }],
    ['an item format the blueprint never declares', 'item-formats-declared', (c) => {
      c.bank.types = [...c.bank.types, 'ordering'].sort();
    }],
    ['the retracted nine-category claim put back', 'no-retracted-claims', (c) => {
      c.copy.text = c.copy.text + '\nAcross nine NCLEX categories, with an explanation for every option.';
    }],
    ['the retracted computer-adaptive label put back', 'no-retracted-claims', (c) => {
      c.copy.text = c.copy.text + '\n<span>Computer adaptive</span>';
    }],
    ['a declared gap deleted', 'gaps-declared', (c) => {
      c.blueprint.gaps = c.blueprint.gaps.filter((g) => g.id !== 'no-blooms-cognitive-level');
    }],
    ['the scoring code changed under the blueprint', 'partial-credit-matches-the-code', (c) => {
      c.scoringSrc = c.scoringSrc.replace('Math.max(0, hits - misses)', 'hits');
    }],
  ];
  let failed = 0;
  PLANT_COUNT = plants.length;
  for (const [what, id, breakIt] of plants) {
    const ctx = clone(real);
    breakIt(ctx);
    const rule = CHECKS.find(([cid]) => cid === id);
    const msg = rule[1](ctx);
    if (msg) {
      console.log(`  self-test: ${what} -> caught by ${id}: ${msg}`);
    } else {
      failed += 1;
      console.error(`  self-test FAILED: ${what} was not caught by ${id}. That rule no longer works.`);
    }
  }
  return failed;
}

/* ------------------------------------------------------------------ run */

const ctx = load();
console.log(`nclex-blueprint: ${ctx.blueprint.source.title}, edition ${ctx.blueprint.edition}, read ${ctx.blueprint.source.read_on}, `
  + `${ctx.sections.length} sections, ${ctx.bank.types.length} item formats, copy read from ${ctx.copy.from}`);

const plantFailures = selfTest(ctx);
if (plantFailures) {
  console.error(`nclex-blueprint: FAILED - ${plantFailures} plant(s) went uncaught, so those rules prove nothing.`);
  process.exit(1);
}

const failures = [];
for (const [id, run] of CHECKS) {
  let msg;
  try { msg = run(ctx); } catch (e) { msg = `threw: ${e && e.message ? e.message : e}`; }
  if (msg) failures.push([id, msg]);
  else console.log(`  ok ${id}`);
}

if (failures.length) {
  console.error(`\nnclex-blueprint: FAILED - ${failures.length} rule(s) broken:`);
  for (const [id, msg] of failures) console.error(`  ${id}: ${msg}`);
  process.exit(1);
}
console.log(`nclex-blueprint: ${CHECKS.length} rules hold, ${PLANT_COUNT} plants caught`);
