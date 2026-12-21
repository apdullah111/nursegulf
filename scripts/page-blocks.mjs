/**
 * Served-HTML text for the single screens that render real content but ship a shell: /cv/, /sim/,
 * /exam/, /mistakes/, /progress/, /study/, /scholarships/ and /practice/all/.
 *
 * Why they need it: each of these renders only after React runs, so a crawler, a link preview and a
 * reader with scripts off got a heading and a footer. What is written here is what the screen is,
 * what it does with the reader's answers, and where the record goes. The first version of this module
 * did that in one paragraph of about fifty words a page, which passes a character floor and says
 * almost nothing; the word gate in scripts/check-page-words.mjs is what stops it happening again.
 *
 * Every number is read from the module the page itself renders from, through pageFacts() in
 * src/prerender.tsx, or from the source file that owns it, with a guard that stops the build rather
 * than letting a stale figure into a sentence. Where a figure is deliberately absent - the two feed
 * pages, whose rows are rebuilt through the day - the reason is written next to the block.
 */

import fs from 'fs';
/* The eight focused collections are data in one place, and this block is the second reader of it: the
   Study card, the picker and this page all name the same collection from the same record, so a rename
   or a new collection cannot leave one of them describing a set that no longer exists. */
import { COLLECTION_SPECS } from '../src/collections.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** Read a number out of the shipped data, and stop the build if it is not there. A typed count goes
    stale in silence; a missing field must not become a sentence. */
function need(cond, what) {
  if (!cond) throw new Error('page-blocks: ' + what);
}

const BANK = () => JSON.parse(fs.readFileSync('public/bank/index.json', 'utf8'));

/** The exam specifications, read from the taxonomy the exam shell itself uses. Both tracks, because
    /exam/ is one address for either sitting. */
function specs() {
  const src = fs.readFileSync('src/taxonomy.ts', 'utf8');
  const gulf = src.slice(src.indexOf('gulf: {'), src.indexOf('nclex: {'));
  const nclex = src.slice(src.indexOf('nclex: {'));
  const num = (text, re, what) => {
    const m = text.match(re);
    need(m, 'taxonomy.ts no longer carries ' + what);
    return Number(m[1]);
  };
  const parts = [...gulf.matchAll(/\{ name: '[^']*', items: (\d+), minutes: (\d+) \}/g)]
    .map((m) => ({ items: +m[1], minutes: +m[2] }));
  need(parts.length >= 2, 'taxonomy.ts no longer lists the SNLE blocks as { name, items, minutes }');
  return {
    gulf: {
      items: num(gulf, /minItems: (\d+)/, 'SPECS.gulf.minItems'),
      breakMinutes: num(gulf, /breakMinutes: (\d+)/, 'SPECS.gulf.breakMinutes'),
      parts,
    },
    nclex: {
      min: num(nclex, /minItems: (\d+)/, 'SPECS.nclex.minItems'),
      max: num(nclex, /maxItems: (\d+)/, 'SPECS.nclex.maxItems'),
      minutes: num(nclex, /timeLimitMinutes: (\d+)/, 'SPECS.nclex.timeLimitMinutes'),
      caseSets: num(nclex, /caseSets: (\d+)/, 'SPECS.nclex.caseSets'),
    },
  };
}

/** How many requirement rules the CV checker scores against, read from the file that holds them. */
function cvRules() {
  const src = fs.readFileSync('src/cv/requirements.ts', 'utf8');
  const n = (src.match(/id: 'sa_[a-z_]+'/g) || []).length;
  need(n >= 8, 'src/cv/requirements.ts no longer lists the SCAFHS requirement rules as id: \'sa_...\'');
  return n;
}

/** The simulator's scenario titles, from the module that defines them. */
function simTitles() {
  const src = fs.readFileSync('src/sim/scenario.ts', 'utf8');
  const titles = [...src.matchAll(/title: '([^']+)'/g)].map((m) => m[1]);
  need(titles.length >= 2, 'src/sim/scenario.ts no longer carries scenario titles as title: \'...\'');
  return titles;
}

/** The study sheets, for the count and the shape of them. */
function sheetCount() {
  const data = JSON.parse(fs.readFileSync('public/bank/notes.json', 'utf8'));
  const sections = data.sections || [];
  need(sections.length > 0, 'public/bank/notes.json carries no sections');
  const bullets = sections.map((s) => (s.bullets || []).length);
  need(bullets.every((n) => n === bullets[0]), 'the study sheets no longer all carry the same number of rules');
  return { sections: sections.length, rules: bullets[0] };
}

function cvBlock(f) {
  if (!f || !f.destinations) return '';
  const rules = cvRules();
  return 'The CV checker reads a CV against two things at once: the requirements the SCFHS classification '
    + `publishes for Saudi Arabia, which are ${plural(rules, 'rule', 'rules')} scored one by one, and what the postings in `
    + `the feed actually ask for, ${plural(f.postings, 'posting', 'postings')} across ${plural(f.countries, 'country', 'countries')}. `
    + `Eight destinations are offered and each is scored on what this site can document for it: where there is no `
    + 'licensing guide for a country yet, the regulator\'s requirements are not scored and the postings are. '
    + 'Every finding says what to add and where it goes, and carries the basis it rests on: a cited requirement, '
    + 'or a count over postings that could actually be read. A posting whose requirements could not be read is '
    + 'counted as unrankable rather than ranked on its title. Each finding is graded, so a blocker reads differently '
    + 'from a gap and a gap from a detail worth tidying, and each says whether the fix is to add something to the CV '
    + 'or to obtain something the CV cannot supply. The CV is pasted as text and read in this browser; nothing is '
    + 'uploaded, and nothing is stored beyond the reading.';
}

function simBlock(f) {
  if (!f) return '';
  const titles = simTitles();
  return `The ICU simulator is a patient in a bed whose monitor is computed from physiology rather than played back: `
    + `the trace, the pressures and the numbers follow from what has been given and what the patient is doing, and they `
    + `deteriorate on their own timeline if nothing is done. It runs ${plural(titles.length, 'scenario', 'scenarios')} - `
    + `${titles.join('; ')} - on a shelf of ${plural(f.items, 'stocked item', 'stocked items')} across `
    + `${plural(f.categories, 'category', 'categories')}, from vasopressors and fluids to sedation, reversal, muscle relaxants, `
    + `cardiac drugs, anticoagulants and the lines that carry them. Every drug entry states its starting dose and the label `
    + `behind it, and the pump, the airway and the line are operated rather than selected. Each case ends in a debrief that `
    + `reads back what was done, in what order, and what it changed. The grading follows the mechanism rather than the `
    + 'name of the drug, and every step it explains carries the source it rests on, a drug label or a published '
    + 'guideline, so a disagreement with the model can be taken to the same page the model read.';
}

function examBlock() {
  const s = specs();
  const bank = BANK();
  const screens = (track) => {
    const n = bank.casesByTrack && bank.casesByTrack[track] && bank.casesByTrack[track].first
      && bank.casesByTrack[track].first.screens;
    need(typeof n === 'number' && n > 1, `bank/index.json has no casesByTrack.${track}.first.screens`);
    return n;
  };
  const [a, b] = s.gulf.parts;
  return 'The exam simulator is the timed shell: a sitting drawn from the same bank the practice screens use, with '
    + 'the exam\'s own clock instead of a stopwatch. Four lengths start from the mock page: a 20-item quick run, one '
    + `case study (${screens('nclex')} linked screens on the NCLEX-RN track, ${screens('gulf')} on the SNLE), a half mock, and the `
    + 'full simulation. The full simulation on the Saudi track is '
    + `${s.gulf.items} four-option items in two blocks of ${a.items} with ${a.minutes} minutes each and a `
    + `${s.gulf.breakMinutes}-minute break between them, which is the published format. On the NCLEX-RN track it is ${s.nclex.min} items inside a `
    + `${Math.round(s.nclex.minutes / 60)}-hour clock, the official minimum, while the real exam adapts between `
    + `${s.nclex.min} and ${s.nclex.max} items. The clock runs whether or not the question is answered, the break is `
    + 'scheduled rather than taken when it suits, and leaving mid-attempt keeps the sitting to resume instead of losing '
    + 'it. The result is scored per section, so it names the areas that cost marks rather than only a total, and every '
    + 'item in the attempt can be reviewed afterwards with its reasoning. A sitting needs an account, it is free, and '
    + 'it is what keeps the score.';
}

function mistakesBlock() {
  return 'Mistakes is the collection of items answered wrong or left blank, in one list, with the section each came '
    + 'from, how many times it has been missed and when it was last seen. It is built from the answers given on this '
    + 'device or in the account, not from a list somebody chose. An item leaves the collection only after two correct '
    + 'answers on two different days with no miss in between: a miss wipes the streak, so a mastered item that goes '
    + 'wrong again comes straight back, and a lucky second attempt the same afternoon clears nothing. That rule is the '
    + 'point of the screen, because a list of what has been seen twice is not a list of what is reliable. Drilling a '
    + 'mistake scores it like any other item and adds to the same record, so the collection shrinks by answering rather '
    + 'than by deleting. Each row keeps the section it came from, how many times it has been missed and when it was '
    + 'last seen, and the section links back to that section\'s practice screen so the drilling happens where the '
    + 'material is. The same record is what Analytics reads, which is why the collection and the readiness number '
    + 'never disagree about the same item.';
}

function progressBlock() {
  return 'Analytics reads the answers this device or this account has recorded and shows where the preparation stands '
    + 'against the blueprint. The readiness number is the only opinionated figure on the site, and it is arithmetic '
    + 'rather than a guess: for each content area, the published weight multiplied by the accuracy in that area, '
    + 'multiplied by how much of one exam\'s worth of items has been answered, capped at one. Ten lucky questions cannot '
    + 'buy an area, and an area with no answers is reported as unmeasured rather than assumed at zero. It is an estimate '
    + 'of preparation and not a predicted score, and the screen says so beside the number. Under it: every area against '
    + 'the blueprint with its weight and its coverage, the topics still weak, and every mock sitting with its date, its '
    + 'length and its score. The record is the one the practice screens write, read back rather than estimated: on this '
    + 'device while signed out, in the account while signed in, and clearing the browser clears the device copy. An '
    + 'area with nothing answered is drawn as unmeasured rather than as a zero, because a section that has not been '
    + 'opened is not a section that was failed, and the screen prints which of the two it is looking at.';
}

function studyBlock() {
  const { sections, rules } = sheetCount();
  return `Study is the bank read rather than answered: one screen per section, ${sections} in all, each with a short `
    + `sheet of ${rules} rules that section's items keep testing, the section's share of the blueprint, and how many items `
    + 'in the bank test it. This address and /learn/ are the same screen: Study is the word in the navigation and the '
    + 'learn address is the canonical one. Each sheet is written as rules rather than as a summary, because the items '
    + 'are written from rules like these: the order to act in, the number to check, the sign that changes the answer. '
    + 'Every item in the bank carries an explanation of the correct answer and, where a reason could be tied to an '
    + 'option, a reason for each wrong option; the sheet is that material condensed to what has to be recalled under a '
    + 'clock. From a section\'s sheet one button opens a ten-item practice set on the same section, so the reading is '
    + 'tested straight away rather than remembered later. Each section screen also states what the bank holds for '
    + 'that section and how the section is filed, so the reading and the practice it leads to describe the same '
    + 'material rather than two versions of it.';
}

function scholarshipsBlock() {
  return 'The scholarships page reads a feed of funded postgraduate places, Master\'s and PhD, checked for an applicant '
    + 'in Egypt. Each row names the award and the body awarding it, the country and city of study, the level, how the '
    + 'funding is paid, the deadline where the funder publishes one, and what the page asks of an applicant: whether it '
    + 'is open to students, whether it wants a secondary-school certificate or a completed degree, or whether the page '
    + 'states no minimum at all. The check for an Egyptian applicant is its own mark on every row, and it is kept apart '
    + 'from the funding badge so the two never read as the same thing. The rows arrive from the site\'s own feed, which '
    + 'is rebuilt through the day, so the page shows when it was last updated rather than a count typed into the page. '
    + 'Nothing is applied for here and nothing is charged: every link goes to the funder, and a link that has stopped '
    + 'answering is marked rather than left looking live. The two filters on the screen are the level and the funding, '
    + 'because those are the two questions an applicant asks first: whether the place is a Master\'s or a PhD, and '
    + 'whether the money is a full award, a partial one, or a fee waiver.';
}

/* /practice/all/ is the address the app used to push for "all sections"; it is the same screen as
   /practice/ and canonicalises to it, but it is served as a page of its own, so it needs its own
   words rather than a copy of the index. */
function practiceAllBlock() {
  const bank = BANK();
  const gulf = (bank.standalone && bank.standalone.gulf) || 0;
  const nclex = (bank.standalone && bank.standalone.nclex) || 0;
  need(gulf > 0 && nclex > 0, 'bank/index.json has no .standalone counts for both tracks');
  const types = (bank.types && bank.types.nclex) || {};
  return 'This is the practice screen with no section chosen, which is the same page as /practice/: every content area '
    + 'is in the pool at once, so a set of ten can hold a pharmacology item next to a maternal-child one. The Saudi SNLE '
    + `track draws on ${gulf.toLocaleString('en-US')} standalone items and the NCLEX-RN track on `
    + `${nclex.toLocaleString('en-US')}, and the bank is not all four-option multiple choice: select-all-that-apply, `
    + 'cloze, highlight, matrix and bowtie items are in it too, which is what both exams do. A set is ten items, '
    + 'least-seen first, so the items you have met least come up before the ones you have met often. Each '
    + 'answer is marked as it is given, with the explanation for the correct option and, where a reason could be tied '
    + 'to an option, a reason for each wrong one. A select-all item is scored by a credit rule rather than '
    + 'all-or-nothing. An item answered wrong or left blank joins Mistakes and stays there until it is cleared, and '
    + 'Analytics reads the same record back against the blueprint, and the section pages carry the same account of '
    + 'themselves for one content area at a time, with the share of the paper that area is worth and how many items '
    + 'the bank holds for it. Signed out, the record is on this device and nowhere else; signed in, the account holds '
    + 'it and every answer is written back to it.';
}

function creditsBlock(f) {
  const list = (f && f.entries) || [];
  if (!list.length) return '';
  const parts = list.map((e) => `${e.what} (${e.who}, ${e.licence})`);
  return `NurseGulf credits ${plural(list.length, 'thing', 'things')} it did not make: ${parts.join('; ')}.`;
}

/* The jobs page. Its block carries no number on purpose: the feed is rebuilt through the day and a
   count copied into the HTML would be a stale figure on a public page. What is written instead is
   what the page holds and how it is kept current, which stays true between rebuilds. */
function jobsBlock() {
  return 'The jobs page reads a feed of nursing vacancies, listed by the country each posting is in. '
    + 'Every posting names the employer, the country, the pay where the employer publishes it and the '
    + 'date it was posted. Each card also says when its apply link was last checked, or that it has '
    + 'not been checked yet.';
}

function readyBlock() {
  return [
    'The report is what one sitting adds up to. It gives the score in each part of the published blueprint with the '
    + '95% interval beside it, the parts that cost the most marks in order, the topics inside them that are still '
    + 'weak, what to work on next from the same bank that was sat, and the documents the pathway asks for in the order '
    + 'the authority asks for them.',
    'The band at the top is NurseGulf\'s own, not the regulator\'s pass mark, and it sits high on purpose: practice '
    + 'items are ones you have been working through, while the real paper is unseen. A sitting too short for the '
    + 'interval to mean anything is given no band at all and is told to sit a longer mock instead. The bands are not '
    + 'yet calibrated against real outcomes, and the report says that on the page it prints.',
    'It does not predict a score. The Saudi exam reports a scaled score with no published percentage equivalent, and '
    + 'the NCLEX passes at a logit standard that cannot be computed from a practice sitting, so what the report shows '
    + 'is what was measured and how sure it is. Sit a mock exam to give it something to read: the sitting is free, '
    + 'and an account is the only thing it asks for.',
  ];
}

/* ---- the eight focused collections, and /diplomas/ -------------------------
 *
 * These nine pages were served as shells until 21 December 2026: each has a title, a canonical and a
 * page of its own because the site links to it, but the set itself is drawn by React, so a crawler got
 * a heading and a footer and the sitemap left all nine out - the collection reason read "it earns a
 * sitemap entry when it carries a block of its own". This is that block.
 *
 * Every number here is read from public/bank/index.json, which is the same file the Study card prints
 * its count from, so the sentence on the page and the number on the card cannot disagree. The rule
 * sentence is read from the collection's own spec rather than restated, for the same reason.
 */
function collectionCount(id) {
  const bank = BANK();
  const byTrack = bank.collections || {};
  for (const track of Object.keys(byTrack)) {
    const n = byTrack[track] && byTrack[track][id];
    if (typeof n === 'number') return n;
  }
  /* The two case-study collections are counted as case sets, not as items: casesByTrack holds how
     many sets exist for each track. A set is several screens long, so counting them as items would
     print a number an order of magnitude below what the picker draws from. */
  const cases = bank.casesByTrack || {};
  const track = id === 'case_studies_gulf' ? 'gulf' : id === 'case_studies' ? 'nclex' : null;
  if (track && cases[track] && typeof cases[track].count === 'number') return cases[track].count;
  return null;
}

function collectionBlock(id) {
  const spec = COLLECTION_SPECS.find((c) => c.id === id);
  need(spec, 'src/collections.mjs no longer defines the collection ' + id);
  const n = collectionCount(id);
  need(n !== null, 'public/bank/index.json no longer counts the collection ' + id);
  const isCases = id === 'case_studies' || id === 'case_studies_gulf';
  const unit = isCases ? 'case set' : 'item';
  const counted = `${Number(n).toLocaleString('en-US')} ${unit}${n === 1 ? '' : 's'}`;
  const trackName = spec.track === 'gulf' ? 'the Saudi SNLE track' : 'the NCLEX track';
  const fields = (spec.fields || []).join(' or ');
  const rule = spec.anyOf
    ? `An item joins it when one of these word stems appears in its ${fields}${spec.section ? `, or when its section is exactly ${spec.section}` : ''}: ${spec.anyOf.map((w) => `"${w}"`).join(', ')}.`
    : `It is drawn from the bank's own case sets.`;
  const drawn = isCases
    ? `the picker opens one set at a time from that pool, so a set is followed screen by screen rather than as a list`
    : `the picker draws ten at a time from that pool, so the same set can be sat more than once without repeating the same order`;
  return [
    `${spec.name} is a focused practice set on ${trackName}. ${spec.blurb} The bank holds ${counted} for it, and ${drawn}.`,
    `The set is built by rule rather than by hand. ${rule} Because the rule is stated, the count on this page is a measurement of the bank rather than a claim about it, and it moves when the bank moves.`,
    isCases
      ? 'A case set is not a list of separate questions: one patient is followed through several screens, and the answer to each screen is judged against the same record, so the reasoning carries from one decision to the next. Each screen explains the correct action and why the alternatives were wrong for that patient at that point.'
      : 'Every item carries the explanation of the correct answer and, where a wrong option has a reason, a reason for that option, so a set is a reading of the material as well as a test of it. A set is free to sit; an account is the only thing it asks for, and it keeps the record of what was missed so the next set can be drawn from it.',
  ];
}

function diplomasBlock() {
  /* The page states one fact - there are none yet - because the diploma feed has never been
     published. It was left out of the sitemap for that thinness (112 characters, under the 149 floor),
     which is the right rule applied to a page nobody had written. This is the page written: what the
     section is for, what a row will carry when the feed publishes, and where the reader goes now.
     It does not invent a diploma, an institution or a date. */
  return [
    'Diplomas is the section for postgraduate nursing diplomas and specialisations: the qualification a registered nurse takes after the licence, the institution that awards it, how long it runs and what it asks for at entry. It is one row per programme, with the source for each row and the date that source was last read, in the same shape as the pathways and the documents.',
    'No row is listed yet. The feed behind this page has never been published, so there is nothing to show and the page says so rather than printing an empty table that looks like a search that failed. When the feed publishes, each row will name the awarding institution, the duration and mode, the entry requirement as the institution states it, the fee where one is published, and the source with the date it was checked.',
    'What the site does hold today is the route to a licence abroad: the Egyptian paperwork on the Egypt pathway, the Saudi SNLE route and the US NCLEX-RN route, each step with its fee, form and source dated. A diploma is what comes after that, and this is where it will be listed.',
  ];
}

const COLLECTION_WRITERS = Object.fromEntries(
  COLLECTION_SPECS.map((c) => [`practice/collection/${c.id}`, () => collectionBlock(c.id)]),
);
const COLLECTION_TITLES = Object.fromEntries(COLLECTION_SPECS.map((c) => [`practice/collection/${c.id}`, c.name]));

const WRITERS = {
  credits: creditsBlock,
  cv: cvBlock, sim: simBlock,
  exam: examBlock, progress: progressBlock, mistakes: mistakesBlock,
  jobs: jobsBlock, scholarships: scholarshipsBlock,
  study: studyBlock, 'practice/all': practiceAllBlock, ready: readyBlock,
  diplomas: diplomasBlock,
  ...COLLECTION_WRITERS,
};
const TITLES = {
  cv: 'CV checker', sim: 'ICU simulator', credits: 'Credits',
  exam: 'Exam simulator', progress: 'Analytics', mistakes: 'Mistakes',
  study: 'Study', 'practice/all': 'Practice',
  jobs: 'Jobs', scholarships: 'Scholarships', ready: 'Gulf Ready report',
  diplomas: 'Professional diplomas',
  ...COLLECTION_TITLES,
};

/**
 * The block for one app route, or '' when this module does not write one for it.
 *
 * opts.heading false drops the <h1>: /credits/ already has one in the licence line that has to come
 * first, and two headings on one page is the sort of thing that only shows up in the served HTML.
 */
export function pageBlock(rel, facts, opts = {}) {
  const key = String(rel || '');
  const write = WRITERS[key];
  if (!write) return '';
  const body = write((facts || {})[key]);
  if (!body) return '';
  /* A writer may return one paragraph or several: the Gulf Ready block carries three, because the
     page it lands on has one heading and nothing under it, and one 200-word paragraph under a
     heading reads as a wall. */
  const paras = Array.isArray(body) ? body : [body];
  /* These two already carry the page's own <h1> in the served HTML, so the block adds the paragraph
     and not a second heading. */
  const noHead = opts.heading === false || key === 'jobs' || key === 'scholarships';
  const head = noHead ? '' : `<h1>${esc(TITLES[key])}</h1>`;
  return `<div class="wrap">${head}${paras.map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
}

export const PAGE_BLOCK_ROUTES = Object.keys(WRITERS);
