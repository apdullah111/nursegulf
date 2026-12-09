/**
 * Served-HTML text for the three pages that render real content but ship a shell: /cv/, /sim/ and
 * /credits/.
 *
 * Every number here is read from the module the page itself renders from, through pageFacts() in
 * src/prerender.tsx: the destination list for the CV checker, the shelf and scenario counts for the
 * simulator, the entries table for the credit page. Nothing is typed in this file, and there is no
 * sentence here that the page does not already support.
 *
 * /diplomas/ is not in this module. Its feed (diplomas/index.json) has never been published, so the
 * only true sentence available is that there are no diplomas yet. That is a page worth building and
 * not worth putting in a sitemap, so it stays out until the feed exists.
 *
 * Branches, same rule as the section blocks: a count that is zero is said out loud, never dropped,
 * and nothing is softened into a claim without a number behind it.
 */

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;

function cvBlock(f) {
  if (!f || !f.destinations) return '';
  const dest = `The CV checker scores a CV against the requirements published for ${plural(f.destinations, 'destination', 'destinations')}.`;
  const feed = f.postings > 0
    ? `It reads the same job feed as the jobs page, which holds ${plural(f.postings, 'posting', 'postings')} across ${plural(f.countries, 'country', 'countries')}.`
    : 'It reads the same job feed as the jobs page, which holds no postings yet.';
  return `${dest} ${feed}`;
}

function simBlock(f) {
  if (!f) return '';
  const shelf = `The ICU simulator runs ${plural(f.scenarios, 'scenario', 'scenarios')} on a shelf of ${plural(f.items, 'stocked item', 'stocked items')} across ${plural(f.categories, 'category', 'categories')}.`;
  return `${shelf} Each case is an opening patient state plus a timeline the patient follows while the learner decides.`;
}

function creditsBlock(f) {
  const list = (f && f.entries) || [];
  if (!list.length) return '';
  const parts = list.map((e) => `${e.what} (${e.who}, ${e.licence})`);
  return `NurseGulf credits ${plural(list.length, 'thing', 'things')} it did not make: ${parts.join('; ')}.`;
}


/* ---------------------------------------------------------------------------------------------
   The five screens that serve a shell and nothing else. Each of these renders real content only
   after React runs, so a crawler, a link preview or a reader with scripts off got a heading and a
   footer. None of these blocks carries a number: the numbers on these screens are the visitor's own
   progress and a bank that is rebuilt, and a figure copied into the HTML would be wrong the moment
   either moved. What is here is what the screen is and what it does, which does not rot.
   --------------------------------------------------------------------------------------------- */

function examBlock() {
  return 'The exam simulator is a timed sitting drawn from the same bank the practice screens use, '
    + 'scored per section so the result shows where marks were lost and not only a total. The sitting '
    + 'runs in this browser and its result is kept on this device with the rest of your progress.';
}

function progressBlock() {
  return 'Analytics reads the answers this device has recorded and shows readiness section by section '
    + 'against the blueprint, the topics that are still weak, and every mock sitting with its date and '
    + 'its score. It is the same record the practice screens write, read back rather than estimated. '
    + 'Nothing here leaves the device, and a cleared browser clears it.';
}

function mistakesBlock() {
  return 'Mistakes is the collection of items answered wrong in a practice set or a mock, with the '
    + 'section each came from and how many times it has been missed. An item leaves the collection '
    + 'once it has been answered correctly twice, on two different days, so a lucky second attempt '
    + 'does not clear it. The collection is kept on this device.';
}

function studyBlock() {
  return 'Study is where the bank is read rather than answered: each section with what the blueprint '
    + 'says it is worth, and the reasoning behind every answer, with its source where one is cited. '
    + 'It is the same bank the practice screens draw from, shown a question at a time instead of scored.';
}

function practiceAllBlock() {
  return 'Practice draws questions from every section of the bank at once and scores each answer as it '
    + 'is given. Each question carries its reasoning, and a wrong answer joins the mistakes collection '
    + 'to be drilled again. Progress is kept on this device.';
}


/* The two feed pages. Their rows arrive at runtime, and the rule for them is different from the
   screens above: no number goes in the block, because the feed is rebuilt through the day and a
   count copied into the HTML would be a stale figure on a public page. What is written instead is
   what the page holds and how it is kept current, which stays true between rebuilds. */
function jobsBlock() {
  return 'The jobs page reads a feed of nursing vacancies, listed by the country each posting is in. '
    + 'Every posting names the employer, the country, the pay where the employer publishes it and the '
    + 'date it was posted. Each card also says when its apply link was last checked, or that it has '
    + 'not been checked yet.';
}

function scholarshipsBlock() {
  return 'The scholarships page reads a feed of funded postgraduate places, Master\'s and PhD, checked '
    + 'for Egypt. Each entry names the award, the country and city of study, the level, how the '
    + 'funding is paid and the deadline where the funder publishes one, with a link to the funder.';
}

const WRITERS = {
  cv: cvBlock, sim: simBlock, credits: creditsBlock,
  exam: examBlock, progress: progressBlock, mistakes: mistakesBlock,
  jobs: jobsBlock, scholarships: scholarshipsBlock,
  study: studyBlock, 'practice/all': practiceAllBlock,
};
const TITLES = {
  cv: 'CV checker', sim: 'ICU simulator', credits: 'Credits',
  exam: 'Exam simulator', progress: 'Analytics', mistakes: 'Mistakes',
  study: 'Study', 'practice/all': 'Practice',
  jobs: 'Jobs', scholarships: 'Scholarships',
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
  /* These two already carry the page's own <h1> in the served HTML, so the block adds the paragraph
     and not a second heading. */
  const noHead = opts.heading === false || key === 'jobs' || key === 'scholarships';
  const head = noHead ? '' : `<h1>${esc(TITLES[key])}</h1>`;
  return `<div class="wrap">${head}<p>${esc(body)}</p></div>`;
}

export const PAGE_BLOCK_ROUTES = Object.keys(WRITERS);
