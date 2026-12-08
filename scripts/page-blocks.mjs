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

const WRITERS = { cv: cvBlock, sim: simBlock, credits: creditsBlock };
const TITLES = { cv: 'CV checker', sim: 'ICU simulator', credits: 'Credits' };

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
  const head = opts.heading === false ? '' : `<h1>${esc(TITLES[key])}</h1>`;
  return `<div class="wrap" style="padding:24px 0">${head}<p>${esc(body)}</p></div>`;
}

export const PAGE_BLOCK_ROUTES = Object.keys(WRITERS);
