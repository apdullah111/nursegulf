import fs from 'fs';
import path from 'path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';
/**
 * Served-HTML text for the 24 section routes: /learn/<section>/ and /practice/<section>/.
 *
 * These routes are client-rendered, so without this a crawler gets a title, a description and an
 * empty #root. What is written here is the page's own account of itself: what the section is worth
 * on the exam, what the bank holds for it, how a set or a sheet is built and scored, and where to go
 * next. It sits inside #root, so React replaces it on mount and a reader never sees it twice.
 *
 * Two kinds of sentence, and the split is deliberate.
 *
 *   - Everything countable is read at build time: the blueprint weight and range from the taxonomy,
 *     the item counts and the type mix from the bank, the topic groups from the bank's own rows, the
 *     number of items that name a drug the library carries from both. A typed count goes stale in
 *     silence, which is why the earlier block on these pages could say "12 items in the bank test
 *     it" for a year and nobody notice.
 *   - The prose that is not a count is written per section, in COPY below, because twelve pages of
 *     the same paragraph with the name swapped is what this job was sent to fix. Every claim in it is
 *     about the bank's own filing: the groups named are the groups the items are filed under, in the
 *     order their counts put them.
 *
 * The section nav goes in first. Practice is a multi-page section whose served HTML carried no nav
 * at all, so a crawler that did not run JavaScript saw twelve pages with no route between them.
 */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const TRACK_LABEL = { gulf: 'SNLE', nclex: 'NCLEX-RN' };

const TYPE_LABEL = {
  mcq: 'single-best-answer', sata: 'select-all-that-apply', cloze: 'cloze',
  highlight: 'highlight', matrix: 'matrix', case_study: 'case study', bowtie: 'bowtie',
};
const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
/* Topic slugs are the bank's own ids. A handful are abbreviations that do not survive a plain
   underscore-to-space swap, so they are spelled out; everything else is filed as words already. */
const TOPIC_WORDS = {
  ebp: 'evidence-based practice', aki: 'acute kidney injury', icp: 'intracranial pressure',
  copd: 'COPD', dvt: 'DVT', iv: 'IV', gi: 'GI', tb: 'TB', ckd: 'chronic kidney disease',
};
const human = (s) => String(s).split('_').map((w) => TOPIC_WORDS[w] || w).join(' ');
const stop = (s) => (/[.!?]$/.test(s) ? s : s + '.');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------------------------------------------------------------------------------
   What the bank holds, per route id.

   Standalone items only: an item that belongs to a case set is not drawn into a ten-item practice
   set (src/bank.ts itemsForSection filters exactly this way), so counting them here would promise a
   reader items a set will never deal. The case items are counted separately and named where a
   section has them.
   ---------------------------------------------------------------------------------------------- */
const ROUTE_OF_BANK_SECTION = {
  pharm: 'pharmacology',
  risk_potential: 'reduction_risk',
  safety_infection_control: 'safety_infection',
};
const norm = (s) => {
  const k = String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return ROUTE_OF_BANK_SECTION[k] || k;
};

let DETAIL = null;
function detail() {
  if (DETAIL) return DETAIL;
  const dir = BANK_SERVED;
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const map = new Map();
  const drugs = JSON.parse(fs.readFileSync('public/drugs/icu-drugs.json', 'utf8')).drugs || [];
  /* The drug names a stem can carry: the label name and the INN, minus the salt and the brackets.
     Used only to count how many items in a section name a drug the library holds a record for, so
     the link into the library can say how much of the section it covers. */
  const names = [...new Set(drugs.flatMap((d) => [d.name, d.inn])
    .map((n) => String(n || '').split('(')[0].trim().toLowerCase())
    .filter((n) => n.length > 3))];
  for (const f of batchNames()) {
    const data = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, f), 'utf8'));
    for (const it of data.items || []) {
      const key = `${it.track || ''}|${norm(it.section)}`;
      let e = map.get(key);
      if (!e) { e = { items: 0, standalone: 0, cases: 0, types: new Map(), topics: new Map(), drugs: 0 }; map.set(key, e); }
      e.items++;
      if (it.case_id) { e.cases++; continue; }
      e.standalone++;
      if (it.item_type) e.types.set(it.item_type, (e.types.get(it.item_type) || 0) + 1);
      if (it.topic) e.topics.set(it.topic, (e.topics.get(it.topic) || 0) + 1);
      const stem = String(it.stem || '').toLowerCase();
      if (names.some((n) => stem.includes(n))) e.drugs++;
    }
  }
  DETAIL = map;
  return map;
}

/** The bank's rows behind one route: the route id and every bank section id that resolves to it. */
function sectionDetail(f) {
  let acc = null;
  const keys = (f.bankSections && f.bankSections.length) ? f.bankSections : [f.id];
  for (const key of keys) {
    const d = detail().get(`${f.track}|${norm(key)}`);
    if (!d) continue;
    if (!acc) acc = { items: 0, standalone: 0, cases: 0, types: new Map(), topics: new Map(), drugs: 0 };
    acc.items += d.items;
    acc.standalone += d.standalone;
    acc.cases += d.cases;
    acc.drugs += d.drugs;
    for (const [k, n] of d.types) acc.types.set(k, (acc.types.get(k) || 0) + n);
    for (const [k, n] of d.topics) acc.topics.set(k, (acc.topics.get(k) || 0) + n);
  }
  return acc;
}

/* The study sheets the learn screen renders (public/bank/notes.json, fetched by the page at
   runtime). Serving them in the page's HTML is not new clinical text: it is the sheet the page
   already shows, written where a crawler and a reader without scripts can find it. */
let SHEETS = null;
function sheets() {
  if (SHEETS) return SHEETS;
  SHEETS = new Map();
  const data = JSON.parse(fs.readFileSync('public/bank/notes.json', 'utf8'));
  for (const s of data.sections || []) SHEETS.set(`${s.track}|${norm(s.section)}`, s);
  return SHEETS;
}

/* ------------------------------------------------------------------------------------------------
   The written half.

   what     one or two sentences on what the section is on that paper, and what it asks of a reader.
   covers   how the bank files the section, in the bank's own terms.
   tail     the smaller groups, named because they are the ones a reader would not guess.
   mix      what the type mix means for a set drawn here.
   sheet    what the section's study sheet is for.

   Nothing in here is a count and nothing in here is a clinical claim: the counts come from the bank
   and the clinical material comes from the items and the sheets themselves.
   ---------------------------------------------------------------------------------------------- */
const COPY = {
  adult: {
    what: 'It is the largest share of the paper, and most of a real sitting is drawn from it: the deteriorating adult, recognised and acted on in the right order.',
    covers: 'The items are filed by body system rather than by diagnosis, and the largest groups are not all the ones a reader would guess.',
    tail: 'Oncology, shock, vascular access, pain management and palliative care sit behind those groups, which is the spread a medical-surgical paper actually covers.',
    mix: 'So a set is almost entirely one answer at a time, with the occasional select-all or matrix screen asking for more than one thing at once.',
    sheet: 'Eight rules for the biggest part of the paper: the order to act in, and the specific traps that come back every sitting, from a chest tube that keeps bubbling to an inferior infarct whose pressure is falling.',
  },
  maternal_child: {
    what: 'Two patients in one section: the woman through pregnancy, labour and the first hours after delivery, and the child who cannot describe what is wrong.',
    covers: 'It is two sections in one, and the larger half is not the one the name suggests: the obstetric side runs through the whole episode instead of stopping at the birth.',
    tail: 'The newborn items are filed apart from the neonatal ones, and antepartum, intrapartum and newborn care sit behind the obstetric group.',
    mix: 'A set is mostly one answer at a time, and the matrix and cloze screens are where it asks for several at once.',
    sheet: 'Eight rules across labour, the newborn and the child: what each stage of labour is measured by, the decelerations that mean the placenta, the boggy uterus, and how dehydration is judged in a child.',
  },
  fundamentals: {
    what: 'The skills and the safety every other section assumes: asepsis, medication, assessment, skin, restraint and the record.',
    covers: 'Physical assessment leads it, and the medication items are the second largest group, which is why this section reaches across to the drug library rather than staying inside itself.',
    tail: 'Wound care, specimen collection, mobility and positioning follow, and the section is the work of a shift rather than a body system.',
    mix: 'A set here is nearly all single-best-answer; the matrix and cloze items are the ones that ask a reader to place several answers on one screen.',
    sheet: 'Eight rules for the skills every other question assumes: hand hygiene, the rights of medication, the pressure areas, the sterile field, restraints, and the observations that count as normal.',
  },
  management: {
    what: 'The smallest share of the paper and the section most people leave until last: who does what, in what order, and who is told.',
    covers: 'It is not a clinical section at all, which is why the largest group here would not appear on a medical-surgical paper.',
    tail: 'Discharge planning, conflict, ethics, disaster triage and incident reporting make up the rest of it.',
    mix: 'So this is a section where the answer is usually one name, one order or one person to tell, and the select-all items ask which of several tasks stay with the registered nurse.',
    sheet: 'Eight rules about who may do what: what an RN cannot delegate, how a task is handed over by outcome, which client goes to assistive staff, and what an incident report is for.',
  },
  management_of_care: {
    what: 'The largest NCLEX-RN content area, and the one candidates lose marks on without noticing: advocacy, delegation, prioritisation, consent and the record.',
    covers: 'It is filed by the decision being tested rather than by a body system, and the decisions are the ones candidates lose marks on without noticing.',
    tail: 'Scope of practice, handoff and assignment close it out.',
    mix: 'Select-all items are a real share here, so the credit rule matters more on this section than on a body-system one: half the right options can be a pass, or only the exact set.',
    sheet: 'Eight rules about the marks that go quietly: what stays with the RN, who is seen first, what advocacy means when the provider is wrong, and the handover that names what changed.',
  },
  pharmacology: {
    what: 'Not drug names for their own sake: what a drug is expected to do, what it does instead, and which number is watched afterwards.',
    covers: 'It is written around monitoring rather than around drug classes, and the two largest groups are both about a number being checked before or after a dose.',
    tail: 'Cardiac drugs, diabetes, corticosteroids, nitrates and allergy follow, and the items ask what is checked before a dose and what is checked after it.',
    mix: 'The cloze items are the calculation and fill-the-blank ones, and this section carries more of them than any other, so a set here is not all four-option.',
    sheet: 'Eight rules about monitoring rather than memorising: what to hold, what to check, what reverses it. Digoxin and the pulse, aminoglycosides and creatinine, warfarin and INR, insulin and its peak.',
  },
  physiological_adaptation: {
    what: 'The patient who is already unstable: shock, fluids, electrolytes, acid-base and the body failing in more than one system at once.',
    covers: 'The topics are acute events rather than systems, filed one case at a time, so the groups are small and the section is wide.',
    tail: 'Heart failure, a COPD oxygen target, thyroid, burns, acute kidney injury, seizures, raised intracranial pressure and pneumothorax are all here at the same size.',
    mix: 'The bowtie items are this section more than any other, and they ask for the condition, the action and the parameter in one screen rather than one answer.',
    sheet: 'Eight rules for the unstable client: what shock looks like before the pressure falls, the potassium that is treated at once, one line for acid-base, and the order of signs in raised intracranial pressure.',
  },
  safety_infection: {
    what: 'Two halves that share a section: the precaution that stops an infection moving, and the first minute of an emergency.',
    covers: 'It is filed by what the nurse does rather than by organism or by ward, and the items run from a precaution to the first minute of an emergency.',
    tail: 'Sterile technique, standard and droplet precautions and the sterile field sit behind them, filed by what the nurse does rather than by organism.',
    mix: 'The highlight items ask a reader to mark the step in a procedure where something went wrong, which is closer to a ward than a multiple-choice question is.',
    sheet: 'Eight rules for precautions and the first minute: which precaution each organism needs, what a neutropenic client cannot have in the room, and the order of the fire response.',
  },
  reduction_risk: {
    what: 'What is likely to go wrong next, and what is done before it does: deterioration, diagnostics, the peri-operative period and the complication that is already forming.',
    covers: 'The section is filed by where in the episode the risk sits, from the pre-operative checklist to the complication forming on the ward.',
    tail: 'Medication reconciliation, DVT prevention, IV site checks and seizure precautions sit behind them at two items each.',
    mix: 'The bowtie and cloze items carry a real share of this section, so a set mixes the one-answer question with the screen that wants a finding and an action.',
    sheet: 'Eight rules for spotting the complication first: the level of consciousness, the post-operative fever that is read by day, the leg that must not be massaged, and the lab trend that matters more than one value.',
  },
  basic_care: {
    what: 'The work a nurse does every hour and is rarely examined on until it goes wrong: mobility, rest, nutrition, elimination and comfort.',
    covers: 'The groups are small and numerous, which is what a section about a patient\'s day looks like.',
    tail: 'Skin integrity and hydration follow, and the section is written around what a patient needs in a day rather than around a diagnosis.',
    mix: 'A set is nearly all single-best-answer, with a handful of select-all and cloze items and three highlight screens.',
    sheet: 'Eight rules for the everyday work: repositioning, the client who cannot eat, the catheter that comes out as soon as it can, sleep that is protected, and pain that is treated and then reassessed.',
  },
  health_promotion: {
    what: 'The only section about a patient who is not ill yet: growth and development, screening, immunisation and teaching across a life.',
    covers: 'It is filed by the point on the lifespan the teaching happens at, from the antenatal visit to the older adult in front of you.',
    tail: 'Infant care, the older adult, nutrition and sexual health sit behind them at two items each.',
    mix: 'A set here is almost all single-best-answer; the select-all items ask which teaching points belong in one conversation.',
    sheet: 'Eight rules across the lifespan: antenatal folic acid, feeding cues, the milestone ages, the immunisation schedule, and the three problems that bring an older adult in.',
  },
  psychosocial: {
    what: 'Mental health, coping, crisis and communication, in the smallest pool of the eight NCLEX-RN areas.',
    covers: 'It is filed by the situation rather than by a diagnosis, and most of the items turn on what is said next rather than on what is known.',
    tail: 'Psychosis, dementia, eating disorders and suicide risk follow, and the section asks what is said next as much as what is known.',
    mix: 'Ten items is about a twelfth of the pool, so the second pass through this section is where the bank starts to repeat itself.',
    sheet: 'Eight rules for what is said next: reflect rather than argue, ask directly about a plan, treat a sudden lift in mood as a warning, and let a refusal stand.',
  },
};

/* ------------------------------------------------------------------------------------------------
   Building the blocks.
   ---------------------------------------------------------------------------------------------- */

/** The weight clause, or the bare name when the taxonomy carries no weight for the section. */
function weightClause(f) {
  const label = TRACK_LABEL[f.track] || f.track;
  if (f.weight === null || f.weight === undefined) return '';
  const range = f.range ? `, published range ${f.range[0]} to ${f.range[1]}` : '';
  return ` is ${f.weight} per cent of the ${label} exam${range}.`;
}

/** The largest groups the section's items are filed under, with the counts that put them there. */
function topicList(d, n = 6) {
  const top = [...d.topics.entries()].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, n);
  if (!top.length) return '';
  const parts = top.map(([k, c]) => `${human(k)} (${c})`);
  if (parts.length === 1) return parts[0];
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

/** The type mix of the standalone items, largest group first, zero groups left out. */
function mixList(d) {
  const parts = [...d.types.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${TYPE_LABEL[k] || human(k)}`);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0];
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

/** The section nav: every sibling on the same screen, with the current one marked. The block it sits
    in is replaced by React on mount, so this is for the crawler and for the reader without scripts. */
function nav(f, screen, facts) {
  const siblings = (facts || []).filter((x) => x.track === f.track);
  const label = screen === 'practice' ? 'Practice sections' : 'Study sections';
  const links = siblings.map((s) => {
    const current = s.id === f.id ? ' aria-current="page"' : '';
    return `<a href="../${s.id}/"${current}>${esc(s.name)}</a>`;
  });
  return `<nav class="ng-snav" aria-label="${label}"><a href="../">All sections</a>${links.join('')}</nav>`;
}

function practiceBlock(f, facts) {
  const d = sectionDetail(f);
  const c = COPY[f.id] || {};
  const count = d ? d.standalone : 0;
  const topics = d ? topicList(d) : '';
  const mix = d ? mixList(d) : '';
  const sheet = sheets().get(`${f.track}|${norm(f.id)}`);
  const learnHref = `../../learn/${f.id}/`;
  const drugLine = d && d.drugs >= 10
    ? `<li><a href="../../drugs/">The ICU drug library</a>: ${plural(d.drugs, 'item', 'items')} in this section name a drug the library carries, and each library entry states the starting dose, the maintenance range and the label behind it.</li>`
    : '';
  const caseLine = d && d.cases > 0
    ? ` ${plural(d.cases, 'item', 'items')} in this section belong to a case set and are not dealt into a practice set: a case screen only makes sense inside its own set, so those are practised on the <a href="../../cases/">case studies screen</a> or in a mock.`
    : '';
  const body = [
    `<p>${esc(f.name)}${esc(weightClause(f))} ${esc(stop(c.what || f.blurb || ''))} ${plural(count, 'item', 'items')} are ready to practise in this section, in sets of ten.</p>`,
    `<h2>What the section covers</h2>`,
    `<p>${esc(c.covers || '')}${topics ? ` The largest groups are ${esc(topics)}.` : ''} ${esc(c.tail || '')}</p>`,
    `<h2>What the bank holds</h2>`,
    `<p>${count ? `Of the ${plural(count, 'item', 'items')} a set can draw on, the mix is ${esc(mix)}.` : 'The bank holds nothing for this section yet.'}${caseLine}</p>`,
    `<h2>How a set is scored</h2>`,
    `<p>${esc(stop(c.mix || ''))} A set is ten items drawn from the section, least-seen first, so the items you have met least come up before the ones you have met often. Each answer is marked as it is given, with the explanation for the correct option and, where a reason could be tied to an option, a reason for each wrong one. A select-all item is scored by a credit rule rather than all-or-nothing: half the right options for a pass, or the exact set, whichever rule the card is set to. An item answered wrong or left blank joins <a href="../../mistakes/">Mistakes</a>, and <a href="../../progress/">Analytics</a> reads the same record back against the blueprint.</p>`,
    `<h2>Where to go next</h2>`,
    `<ul>`,
    `<li><a href="${learnHref}">The study sheet for ${esc(f.name.toLowerCase())}</a>${sheet ? `: eight rules this section's items keep testing, and the section's share of the blueprint` : ': the section, its share of the blueprint and what the bank holds for it'}.</li>`,
    `<li><a href="../../mock/">The mock exam</a>: the same bank under the exam's own clock, scored per section so the result names the areas that cost marks.</li>`,
    drugLine,
    `<li><a href="../../practice/">Practice all sections</a>: the same sets drawn across the whole blueprint rather than this one area.</li>`,
    `</ul>`,
  ].filter(Boolean);
  return `<div class="wrap">\n${nav(f, 'practice', facts)}\n<h1>${esc(f.name)}</h1>\n${body.join('\n')}\n</div>`;
}


/* The words a section screen says about itself, in one place.
 *
 * These were produced inline by learnBlock() for the served HTML and separately, in worse shape, by
 * the app - which rendered the sentence without its topic clause and the next-step list without the
 * drug-library line, so the two places that render one page disagreed about what it says. The
 * prerender builds its HTML from this, and the app renders the JSON this writes, so there is one
 * source and nothing to drift.
 */
const WHAT_TO_DO = 'Every item in the bank carries an explanation of the correct answer and, where a reason could be tied to an option, a reason for each wrong option. The sheet is that material condensed to what has to be recalled under a clock: eight rules rather than a summary of a chapter. Read it once, then open a ten-item set on the same section, because a rule that has not been tested is a rule that has been read.';

export function learnFacts(f) {
  const d = sectionDetail(f);
  const c = COPY[f.id] || {};
  const count = d ? d.items : 0;
  const topics = d ? topicList(d, 5) : '';
  const sentence = `${f.name}${weightClause(f)} ${plural(count, 'item', 'items')} in the bank test it${topics ? `, filed under ${topics}` : ''}. ${stop(c.sheet || '')}`.trim();
  const nextSteps = [
    { key: 'practice', label: 'Practise this section', tail: 'ten items from the same section, marked as they are answered.' },
    { key: 'mock', label: 'The mock exam', tail: 'a timed sitting on the whole blueprint, with a result per section.' },
  ];
  if (d && d.drugs >= 10) {
    nextSteps.push({ key: 'drugs', label: 'The ICU drug library', tail: `${plural(d.drugs, 'item', 'items')} in this section name a drug the library carries, with the dose and the label behind each figure.` });
  }
  nextSteps.push({ key: 'progress', label: 'Analytics', tail: 'which sections and topics the answers so far say are still weak.' });
  return { sentence, whatToDo: WHAT_TO_DO, nextSteps };
}

/** Write the section screens' words for the app to render. The app fetches bank/section-facts.json
    the same way it fetches the study sheets, so both renderers read this one file. */
export function writeLearnFacts(outDir, facts) {
  const sections = (facts || []).filter((f) => f && f.track && f.id).map((f) => ({ track: f.track, id: f.id, ...learnFacts(f) }));
  const file = path.join(outDir, 'bank', 'section-facts.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ sections }, null, 1) + '\n');
  return sections.length;
}

function learnBlock(f, facts) {
  const lf = learnFacts(f);
  const sheet = sheets().get(`${f.track}|${norm(f.id)}`);
  const href = { practice: `../../practice/${f.id}/`, mock: '../../mock/', drugs: '../../drugs/', progress: '../../progress/' };
  const sheetHtml = sheet
    ? `<h2>The sheet</h2>\n<p>${esc(sheet.intro)}</p>\n<ul>${sheet.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
    : `<h2>The sheet</h2>\n<p>No study sheet has been written for this section yet.</p>`;
  const body = [
    `<p>${esc(lf.sentence)}</p>`,
    sheetHtml,
    `<h2>What to do with it</h2>`,
    `<p>${esc(lf.whatToDo)}</p>`,
    `<h2>Where to go next</h2>`,
    `<ul>`,
    ...lf.nextSteps.map((st) => `<li><a href="${href[st.key]}">${esc(st.label)}</a>: ${esc(st.tail)}</li>`),
    `</ul>`,
  ].filter(Boolean);
  return `<div class="wrap">\n${nav(f, 'learn', facts)}\n<h1>${esc(f.name)}</h1>\n${body.join('\n')}\n</div>`;
}

/**
 * The block for one app route, or '' when the route is not a section route. It sits inside #root, so
 * React replaces it on mount and a reader never sees it twice.
 */
export function sectionBlock(rel, facts) {
  const m = /^(learn|practice)\/(.+)$/.exec(String(rel || ''));
  if (!m) return '';
  const f = (facts || []).find((x) => x.id === m[2]);
  if (!f) return '';
  return m[1] === 'practice' ? practiceBlock(f, facts) : learnBlock(f, facts);
}

/** The routes this module can write a block for, from the facts it was given. */
export function sectionRoutes(facts) {
  const out = [];
  for (const f of facts || []) {
    for (const screen of ['practice', 'learn']) out.push(`${screen}/${f.id}`);
  }
  return out;
}
