/**
 * Server-rendered content for app routes.
 *
 * /practice/, /mock/, /learn/ and /cases/ are client-rendered: the served HTML carries a title, a
 * description and a canonical, and an empty #root, so a crawler that does not run JavaScript gets
 * nothing. The credits page already solves this with one injected licence line; this module is the
 * same mechanism with the content moved out of the prerender loop.
 *
 * Every number here is read from the bank at build time. The counts that disagree when they are
 * typed twice - 1,260 standalone Gulf items, 1,300 in the Gulf bank, 43 case sets - are exactly why.
 */
import fs from 'fs';
import path from 'path';

const DIR = 'public/bank';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function readBank() {
  const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
  const sets = new Map();
  const screens = new Map();
  const trackOf = new Map();
  for (const f of index.files || []) {
    const data = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    for (const c of data.cases || []) if (c.case_id) sets.set(c.case_id, c);
    for (const it of data.items || []) {
      if (!it.case_id) continue;
      screens.set(it.case_id, (screens.get(it.case_id) || 0) + 1);
      if (!trackOf.has(it.case_id)) trackOf.set(it.case_id, it.track || 'gulf');
    }
  }
  return { index, sets, screens, trackOf };
}

function oneLine(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ')) + '…';
}

/** /cases/ - generated from the bank so the list and its counts cannot drift from what the app opens. */
export function casesBlock() {
  const { sets, screens, trackOf } = readBank();
  const ids = [...sets.keys()].filter((id) => trackOf.get(id) === 'gulf').sort();
  if (!ids.length) {
    throw new Error('app-blocks: no Gulf case sets found in the bank, refusing to write an empty block');
  }
  const totalScreens = ids.reduce((n, id) => n + (screens.get(id) || 0), 0);
  const items = ids.map((id) => {
    const c = sets.get(id);
    const n = screens.get(id) || 0;
    return `<li><b>${esc(c.title || 'Case study')}</b>. ${n} linked screens. ${esc(oneLine(c.case_stem, 150))}</li>`;
  }).join('');
  return `<div class="wrap" style="padding:24px 0">
<h1>Case studies</h1>
<p>The bank holds ${ids.length} case sets for the Gulf track, ${totalScreens} linked screens in all, one screen per clinical-judgment step: recognise, analyse, prioritise, plan, act, evaluate.</p>
<ul>${items}</ul>
</div>`;
}

/** Read a number out of the shipped data, and stop the build if it is not there. A typed count goes
    stale in silence; a missing field must not become a sentence. */
function need(cond, what) {
  if (!cond) throw new Error('app-blocks: ' + what);
}

function taxonomy() {
  const src = fs.readFileSync('src/taxonomy.ts', 'utf8');
  const spec = src.slice(src.indexOf('export const SPECS'));
  const gulf = spec.slice(spec.indexOf("gulf:"), spec.indexOf("nclex:"));
  const num = (re, what) => {
    const m = gulf.match(re);
    need(m, 'taxonomy.ts no longer carries ' + what);
    return Number(m[1]);
  };
  const parts = [...gulf.matchAll(/\{ name: '[^']*', items: (\d+), minutes: (\d+) \}/g)].map((m) => ({ items: +m[1], minutes: +m[2] }));
  need(parts.length >= 2, 'taxonomy.ts no longer lists the Gulf blocks as { name, items, minutes }');
  const sections = [...src.matchAll(/\{ id: '([a-z_]+)', track: 'gulf', name: '([^']+)',[^}]*?weight: (\d+), range: \[(\d+), (\d+)\]/g)]
    .map((m) => ({ id: m[1], name: m[2], weight: +m[3], range: [+m[4], +m[5]] }));
  need(sections.length === 4, 'taxonomy.ts no longer lists four Gulf sections');
  const nclex = [...src.matchAll(/\{ id: '[a-z_]+', track: 'nclex', name: '([^']+)',[^}]*?weight: (\d+), range: \[(\d+), (\d+)\]/g)]
    .map((m) => ({ name: m[1], weight: +m[2] }));
  need(nclex.length === 8, 'taxonomy.ts no longer lists eight NCLEX sections');
  return {
    fullItems: num(/minItems: (\d+)/, 'SPECS.gulf.minItems'),
    breakMinutes: num(/breakMinutes: (\d+)/, 'SPECS.gulf.breakMinutes'),
    parts, sections, nclex,
  };
}

/** /practice/ */
export function practiceBlock() {
  const { index } = readBank();
  const standalone = index.standalone && index.standalone.gulf;
  need(typeof standalone === 'number' && standalone > 0, 'bank/index.json has no .standalone.gulf');
  const types = (index.types && index.types.gulf) || {};
  for (const t of ['sata', 'cloze', 'highlight', 'matrix']) need(types[t] > 0, 'bank/index.json has no .types.gulf.' + t + ', which the block names');
  need(((index.types || {}).nclex || {}).bowtie > 0, 'bank/index.json has no .types.nclex.bowtie, which the block names');
  /* The prose says every item carries an explanation for the correct answer and for each wrong
     option. That was checked once by sampling; here it is checked across the whole bank, and the
     build fails rather than shipping a sentence the data does not support. */
  let missing = 0;
  let noWrong = 0;
  for (const f of index.files || []) {
    const data = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    for (const it of data.items || []) {
      const wrong = it.explanations_wrong;
      if (!it.explanation_correct) missing++;
      /* A wrong-option reason that could not be tied to an option is withheld rather than guessed,
         so an item can carry none. The count is printed so a regression that empties the bank is
         visible in the build log; the sentence below is worded to stay true either way. */
      const keyed = wrong && typeof wrong === 'object' && !Array.isArray(wrong) && Object.keys(wrong).length > 0;
      if (!keyed && it.item_type !== 'matrix') noWrong++;
    }
  }
  need(missing === 0, missing + ' item(s) in the bank carry no explanation of the correct answer');
  if (noWrong) console.log('bank: ' + noWrong + ' item(s) carry no wrong-option reasons (withheld because the reason could not be tied to an option)');
  const { sections } = taxonomy();
  const names = sections.map((s) => s.name.toLowerCase()).join(', ');
  return `<div class="wrap" style="padding:24px 0">
<h1>Practice</h1>
<p>Practice is the item bank, ten items at a time. Each set draws from one content area or from all of them: ${names} for the Saudi SNLE track, and the eight NCLEX-RN content areas for the other track. The Saudi track has ${standalone.toLocaleString('en-US')} standalone items available today. The items are not all four-option multiple choice: the bank also holds SATA, cloze, highlight, matrix and bowtie items, which is what both exams do. Every item carries an explanation for the correct answer, and the wrong options are explained wherever the bank has a reason for them. An item you miss is kept in Mistakes and stays there until you clear it, so a second pass is built from your own gaps rather than from the whole bank.</p>
</div>`;
}

/** /mock/ */
export function mockBlock() {
  const { index } = readBank();
  const t = taxonomy();
  const counts = (index.counts && index.counts.gulf) || {};
  const total = index.totals && index.totals.gulf;
  need(typeof total === 'number', 'bank/index.json has no .totals.gulf');
  const order = ['adult', 'maternal_child', 'fundamentals', 'management'];
  for (const k of order) need(typeof counts[k] === 'number', 'bank/index.json has no .counts.gulf.' + k);
  const [a, b] = t.parts;
  const w = t.sections.map((s) => s.weight);
  const half = Math.round(t.fullItems / 2);
  return `<div class="wrap" style="padding:24px 0">
<h1>Mock exam</h1>
<p>Mock exam is a timed attempt on the published blueprint, in three lengths: a 20-item quick mock in two blocks of 10 with 12 minutes each, a half mock of ${half} items in two blocks of ${Math.round(half / 2)} with ${Math.round((b.minutes * half) / b.items)} minutes each, and a full simulation of ${t.fullItems} items in two blocks of ${a.items} with ${a.minutes} minutes each. The full length matches the Saudi format, including the ${t.breakMinutes}-minute break between the two parts. The question mix follows the published section weights: adult nursing ${w[0]} per cent, maternal-child ${w[1]}, fundamentals ${w[2]}, management and leadership ${w[3]}. The bank holds ${counts.adult}, ${counts.maternal_child}, ${counts.fundamentals} and ${counts.management} items for those four areas, ${total.toLocaleString('en-US')} for the track. After an attempt, the result gives the score, the areas that cost you marks, and a review of every item.</p>
</div>`;
}

/** /learn/ */
export function learnBlock() {
  const { index } = readBank();
  const t = taxonomy();
  const counts = (index.counts && index.counts.gulf) || {};
  const byId = { adult: counts.adult, maternal_child: counts.maternal_child, fundamentals: counts.fundamentals, management: counts.management };
  const parts = t.sections.map((s) => `${s.name.toLowerCase()} ${s.weight} per cent of the exam with a published range of ${s.range[0]} to ${s.range[1]}`).join(', ');
  const hi = t.nclex.reduce((m, s) => (s.weight > m.weight ? s : m), t.nclex[0]);
  const lo = t.nclex.reduce((m, s) => (s.weight < m.weight ? s : m), t.nclex[0]);
  const items = t.sections.map((s) => `${byId[s.id]} items in the bank test it`).join(', ');
  return `<div class="wrap" style="padding:24px 0">
<h1>Study</h1>
<p>Study is one screen per section. For the Saudi SNLE track, ${parts}. Each screen shows the section's share, the range it is allowed to move within, how many items in the bank test it (${items}), and a short description of what the section covers. The same screens exist for the eight NCLEX-RN content areas, from ${hi.name.toLowerCase()} at ${hi.weight} per cent down to ${lo.name.toLowerCase()} at ${lo.weight}. The weights are the published blueprint's rather than an estimate: the SCFHS applicant guide for the Saudi exam and the 2026 NCSBN test plan for the NCLEX.</p>
</div>`;
}

/** Every route id that must end up with content in #root. The build fails if one does not. */
export const BLOCK_ROUTES = ['practice', 'mock', 'learn', 'cases'];

export function appBlock(rel) {
  switch (rel) {
    case 'practice': return practiceBlock();
    case 'mock': return mockBlock();
    case 'learn': return learnBlock();
    case 'cases': return casesBlock();
    default: return '';
  }
}
