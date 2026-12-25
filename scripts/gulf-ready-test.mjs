#!/usr/bin/env node
/* Proves the Gulf Ready verdict, including the cases where it must refuse to answer.

   The failure this exists for is a report that looks authoritative and is not: a short sitting
   rounded into "Ready", a section worth 10 marks counted the same as one worth 40, a band presented
   as if a regulator had set it. None of those show up in a screenshot, so each one is a case here.

   The first case is the control: the same arithmetic done by hand, so if the engine drifts the
   control fails before anything else does. */
import fs from 'node:fs';
import { buildReadyReport, wilson, BLUEPRINT, BANDS } from './gulf-ready.mjs';

const failures = [];
const check = (what, ok, detail) => {
  if (!ok) failures.push({ what, detail });
};

/* A sitting of known shape: 40 adult of which 24 right (60%), 30 maternal of which 27 right (90%),
   20 fundamentals of which 16 right (80%), 10 management of which 9 right (90%). */
const rows = [];
const add = (section, total, correct, topic = 'core') => {
  for (let i = 0; i < total; i++) rows.push({ section, topic, correct: i < correct });
};
add('adult', 40, 24);
add('maternal_child', 30, 27);
add('fundamentals', 20, 16);
add('management', 10, 9);

const r = buildReadyReport({ track: 'gulf', rows });

/* ---- 1. the control: the composite by hand
   (40*.60 + 30*.90 + 20*.80 + 10*.90) / 100 = (24 + 27 + 16 + 9) / 100 = 76.0 */
check('composite is the weighted mean of the section scores', r.composite === 76, r.composite);
check('a section worth 40 with 60% is the biggest cost', r.sections.find((s) => s.id === 'adult').marksLost === 0.16,
  r.sections.find((s) => s.id === 'adult').marksLost);
check('the section worth 10 costs a tenth as much', r.sections.find((s) => s.id === 'management').marksLost === 0.01,
  r.sections.find((s) => s.id === 'management').marksLost);

/* ---- 2. a weak section keeps a high composite off "ready" */
check('76% composite with a 60% section is borderline, not ready', r.band === 'borderline', [r.band, r.lo, r.hi]);
check('a sitting near a cut is flagged as near it', r.nearCut === true, [r.lo, r.hi]);
check('the weakest section is named first as the reason', r.reasons[0].text.includes('Adult nursing'), r.reasons[0].text);

/* ---- 3. the same sitting with the weak section fixed is ready */
const fixed = [];
const add2 = (section, total, correct) => { for (let i = 0; i < total; i++) fixed.push({ section, topic: 'core', correct: i < correct }); };
add2('adult', 40, 32);
add2('maternal_child', 30, 27);
add2('fundamentals', 20, 16);
add2('management', 10, 9);
const r2 = buildReadyReport({ track: 'gulf', rows: fixed });
check('80% composite with every section above the floor is ready', r2.band === 'ready', [r2.band, r2.composite, r2.lo, r2.hi]);

/* ---- 4. a short sitting must refuse to place anybody
   12 items, 9 right: 75%, sitting exactly on the ready cut, with a wide interval. */
const short = [];
for (let i = 0; i < 12; i++) short.push({ section: 'adult', topic: 'cardiac', correct: i < 9 });
const r3 = buildReadyReport({ track: 'gulf', rows: short });
check('a 12-item sitting cannot be placed', r3.band === 'unplaced', [r3.band, r3.composite, r3.lo, r3.hi]);
check('and it says why', r3.cautions.some((c) => c.includes('Below 30')), r3.cautions);

/* ---- 5. the control for case 4: the same proportion with enough items is placed
   300 items at 80% is far from every boundary. */
const long = [];
for (let i = 0; i < 300; i++) long.push({ section: 'adult', topic: 'cardiac', correct: i < 240 });
const r4 = buildReadyReport({ track: 'gulf', rows: long });
check('300 items at 80% is placed, not refused', r4.band === 'ready', [r4.band, r4.lo, r4.hi]);

/* ---- 6. no predicted exam score, ever, in any report */
const allText = [r, r2, r3, r4].flatMap((x) => [...x.cautions, ...x.reasons.map((y) => y.text)]).join(' ');
check('no predicted scaled score or probability appears', !/predicted (scaled )?score is|% chance|probability of passing is/i.test(allText), allText.slice(0, 200));
check('the SNLE scaled score is described as not convertible', allText.includes('no percentage equivalent'), 'missing');

/* ---- 7. NCLEX track says the logit thing, not a percentage claim */
const nc = buildReadyReport({ track: 'nclex', rows: [{ section: 'pharmacology', topic: 'insulin', correct: true }] });
check('the NCLEX report says a logit cannot be computed', nc.cautions.some((c) => c.includes('logit') && c.includes('cannot be computed')), nc.cautions[0]);

/* ---- 8. an item outside the blueprint is left out and said so */
const stray = buildReadyReport({ track: 'gulf', rows: [...fixed, { section: 'unfiled', topic: 'x', correct: true }] });
check('a stray item does not move the composite', stray.composite === r2.composite, [stray.composite, r2.composite]);
check('and the report says it was left out', stray.reasons.some((y) => y.kind === 'note'), stray.reasons.map((y) => y.kind));

/* ---- 9. Wilson, against known values */
const [lo, hi] = wilson(9, 12);
check('wilson(9,12) lower bound is about 0.47', Math.abs(lo - 0.4675) < 0.005, lo);
check('wilson(9,12) upper bound is about 0.91', Math.abs(hi - 0.9111) < 0.005, hi);
check('wilson with no items is 0..0', wilson(0, 0).join() === '0,0', wilson(0, 0));

/* ---- 10. determinism */
const again = buildReadyReport({ track: 'gulf', rows });
check('the same sitting always gives the same report', JSON.stringify(again) === JSON.stringify(r), 'differs');

/* ---- 11. the weights in the engine are the weights in the app's taxonomy
   src/taxonomy.ts carries the same sections for the UI. Two copies is exactly how a blueprint drifts
   from what the pages claim, so this reads the source and compares. */
const taxonomy = fs.readFileSync(new URL('../src/taxonomy.ts', import.meta.url), 'utf8');
for (const [track, plan] of Object.entries(BLUEPRINT)) {
  for (const s of plan) {
    const re = new RegExp(`\\{ id: '${s.id}', track: '${track}'[^}]*weight: (\\d+)`);
    const m = taxonomy.match(re);
    check(`taxonomy carries ${track}/${s.id} at weight ${s.weight}`, !!m && Number(m[1]) === s.weight, m ? m[1] : 'not found');
  }
}

/* ---- 12. the bands are the bands in the doc */
const doc = fs.readFileSync(new URL('../docs/gulf-ready-pass-standard.md', import.meta.url), 'utf8');
check('the doc states the ready cut the engine uses', doc.includes(`${BANDS.ready} per cent`), BANDS.ready);
check('the doc states the section floor the engine uses', doc.includes(`below ${BANDS.section}`), BANDS.section);

if (failures.length) {
  console.error(`gulf-ready: ${failures.length} failure(s)`);
  for (const f of failures) console.error(`  - ${f.what} (got ${JSON.stringify(f.detail)})`);
  process.exit(1);
}
console.log('gulf-ready: all checks pass');
