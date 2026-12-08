/**
 * Served-HTML text for the 24 section routes: /learn/<section>/ and /practice/<section>/.
 *
 * These routes are client-rendered, so without this a crawler gets a title, a description and an
 * empty #root. The content is the same three facts the page itself shows, and every one of them comes
 * from data already in the repository: the taxonomy for what the section is and what the blueprint
 * says about it, the bank manifest for how much of the bank tests it. Nothing here is typed by hand,
 * and nothing is added to the sentence beyond those three.
 *
 * Two rules, because publishing 24 sentences at once is the worst possible way to get one wrong:
 *   - a section with no published weight drops the weight clause; it does not get a softer wording
 *     that says the same thing without the number
 *   - a section with no items says so; the count is never quietly left out
 */

const TRACK_LABEL = { gulf: 'SNLE', nclex: 'NCLEX-RN' };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stop = (s) => (/[.!?]$/.test(s) ? s : s + '.');

/** The blueprint clause, or the bare name when the taxonomy carries no weight for the section. */
function blueprint(f) {
  const label = TRACK_LABEL[f.track] || f.track;
  if (f.weight === null || f.weight === undefined) return esc(stop(f.name));
  const range = f.range ? `, published range ${f.range[0]} to ${f.range[1]}` : '';
  return esc(`${f.name} is ${f.weight} per cent of the ${label} exam${range}.`);
}

/** How much of the bank tests the section. Zero is said out loud. */
function coverage(f, screen) {
  if (screen === 'practice') {
    return f.items > 0
      ? esc(`${f.items} items in the bank are ready to practise in this section.`)
      : esc('No items are ready to practise in this section yet.');
  }
  return f.items > 0
    ? esc(`${f.items} items in the bank test it.`)
    : esc('No items in the bank test it yet.');
}

/**
 * The block for one app route, or '' when the route is not a section route. It sits inside #root, so
 * React replaces it on mount and a reader never sees it twice.
 */
export function sectionBlock(rel, facts) {
  const m = /^(learn|practice)\/(.+)$/.exec(String(rel || ''));
  if (!m) return '';
  const screen = m[1];
  const f = (facts || []).find((x) => x.id === m[2]);
  if (!f) return '';
  const blurb = (f.blurb || '').trim();
  const body = [blueprint(f), blurb ? esc(stop(blurb)) : '', coverage(f, screen)].filter(Boolean).join(' ');
  return `<div class="wrap" style="padding:24px 0"><h1>${esc(f.name)}</h1><p>${body}</p></div>`;
}

/** The routes this module can write a block for, from the facts it was given. */
export function sectionRoutes(facts) {
  const out = [];
  for (const f of facts || []) {
    for (const screen of ['practice', 'learn']) out.push(`${screen}/${f.id}`);
  }
  return out;
}
