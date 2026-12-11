#!/usr/bin/env node
/* The word floor for the pages that exist to be read, checked on the built tree.

     node scripts/check-page-words.mjs            # the gate: exits 1 when a page is under its floor
     node scripts/check-page-words.mjs --report   # the same measurement, printed, always exit 0

   Why words and not characters: scripts/page-text.mjs already refuses a page with no text of its own,
   and its floor is 149 characters, which is a heading and a clause. That gate was set where the
   shortest real page was, and it does what it says. It does not answer the question a search result
   asks, which is whether the page says anything a person searching for it would want. Practice and
   learn were passing it at seventy words a page: a card, the section name and one sentence.

   So this gate measures words, on the served HTML, per section, with the floor written down here.
   What it counts is the page's own prose: the inline scripts, the founder footer and any <nav> are
   stripped first, because a footer is the same sentence on every page, a JSON summary is not text,
   and a list of links is not the page saying something. That is the whole reason a page cannot be
   carried over its floor by its own navigation.

   The floors are per section and they are set below what the pages carry today, not at it: a floor
   set at the measurement fails the next time somebody tightens a sentence. They are high enough that
   the page they were written for cannot pass: practice and learn were at 73 and 89 words a page.
*/
import fs from 'fs';
import path from 'path';
import { contentWords } from './page-text.mjs';

const DIST = process.argv.includes('--dist')
  ? process.argv[process.argv.indexOf('--dist') + 1]
  : 'dist';
const REPORT = process.argv.includes('--report');

/* The twelve content areas, in the order the taxonomy lists them. Both screens exist for each, and
   the floors are the same on both because a reader arrives at either one from a search result. */
const SECTIONS = [
  'adult', 'maternal_child', 'fundamentals', 'management',
  'management_of_care', 'pharmacology', 'physiological_adaptation', 'safety_infection',
  'reduction_risk', 'basic_care', 'health_promotion', 'psychosocial',
];

/* page -> floor, and the reason where the floor is not the section default.

   section: practice and learn. A section page carries the section's blueprint weight, what the bank
   holds for it, how a set or a sheet works, and where to go next. 180 words is about two thirds of
   what they carry now, and it is more than twice what any of them carried before this gate existed.

   index: the two section landing pages. They name every section in the track, so they carry more.

   single: the eight screens that were serving one paragraph. Each now states what the screen is, what
   it does with the reader's answers and where the record goes. 170 is below every one of them.

   /diplomas/ is not in this gate, and the reason is written down because an absence reads as an
   oversight. Its served text is not a block: src/prerender.tsx renders the whole courses list into
   that page, so the page measures 5,035 words today and would measure about forty the day the
   courses feed stopped publishing. A gate that fails the deploy because a feed was not refreshed is
   a gate that gets switched off, and the feed's own freshness guard is where that belongs. */
const FLOORS = {
  'practice': { floor: 200, group: 'index' },
  'practice/all': { floor: 200, group: 'index' },
  'learn': { floor: 180, group: 'index' },
  'exam': { floor: 170, group: 'single' },
  'mistakes': { floor: 170, group: 'single' },
  'progress': { floor: 170, group: 'single' },
  'study': { floor: 170, group: 'single' },
  'cv': { floor: 170, group: 'single' },
  'sim': { floor: 170, group: 'single' },
  'scholarships': { floor: 170, group: 'single' },
  /* Two screens served to a reader who has not sat anything yet, and to a crawler: /ready/ is the
     report's empty state and /mock/ is the shelf of lengths. Between them they carried one
     paragraph, and a verdict page with a sentence under it reads as a broken feature. */
  'ready': { floor: 170, group: 'single' },
  /* The plan builder is mostly controls - three questions and eleven chips - so its prose is the
     lede, the paragraph that says what the plan is composed from, and the footer. 150 is below what
     it carries and high enough that a page which lost its explanation fails rather than shipping as
     a form with a title. */
  'plan': { floor: 150, group: 'single' },
  'mock': { floor: 200, group: 'index' },
};
for (const id of SECTIONS) {
  FLOORS[`practice/${id}`] = { floor: 180, group: 'section' };
  FLOORS[`learn/${id}`] = { floor: 180, group: 'section' };
}

/** The pages this gate is about, in a stable order. */
export const PAGES = Object.keys(FLOORS);

/** One page's measurement, or a reason it could not be measured. */
export function measure(dist, page) {
  const file = path.join(dist, page, 'index.html');
  if (!fs.existsSync(file)) {
    return { page, words: 0, floor: FLOORS[page].floor, missing: true };
  }
  const html = fs.readFileSync(file, 'utf8');
  return { page, words: contentWords(html), floor: FLOORS[page].floor };
}

if (process.argv[1] && process.argv[1].endsWith('check-page-words.mjs')) {
  if (!fs.existsSync(DIST)) {
    console.error(`check-page-words: FAILED - no build at ${DIST}. This gate reads the served HTML, not the source.`);
    process.exit(1);
  }
  const rows = PAGES.map((p) => measure(DIST, p));
  const missing = rows.filter((r) => r.missing);
  const short = rows.filter((r) => !r.missing && r.words < r.floor);

  if (REPORT) {
    for (const r of rows) {
      const mark = r.missing ? 'MISSING' : r.words >= r.floor ? 'ok' : 'SHORT';
      console.log(`${String(r.words).padStart(4)} words  floor ${String(r.floor).padStart(3)}  ${mark.padEnd(7)} ${r.page}`);
    }
    const total = rows.reduce((n, r) => n + r.words, 0);
    console.log(`${rows.length} pages, ${total} words, ${Math.round(total / rows.length)} average`);
    process.exit(0);
  }

  /* A page the build did not write is a failure, not a skip: this gate exists because a page that
     says nothing looks exactly like a page that works. */
  const problems = [];
  for (const r of missing) problems.push(`${r.page}: no page was built at ${path.join(DIST, r.page, 'index.html')}`);
  for (const r of short) problems.push(`${r.page}: ${r.words} words, under the floor of ${r.floor}`);
  if (problems.length) {
    console.error('check-page-words: FAILED - ' + problems.length + ' page(s) serve too little text to be a page:');
    for (const p of problems) console.error('  - ' + p);
    console.error('  The floor for each section is written down in scripts/check-page-words.mjs. Write the page.');
    process.exit(1);
  }
  const avg = Math.round(rows.reduce((n, r) => n + r.words, 0) / rows.length);
  console.log(`check-page-words: ${rows.length} pages, lowest ${Math.min(...rows.map((r) => r.words))} words, ${avg} average, all above their floors`);
}
