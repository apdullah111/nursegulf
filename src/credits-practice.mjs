/**
 * The practice question sources, rendered once for both readers.
 *
 * src/practiceCredit.tsx renders these cards in React; scripts/prerender.mjs writes the same cards
 * into the served HTML, because an attribution that exists only after JavaScript is an attribution
 * a crawler, and a reader whose script never runs, does not get. The licence is the reason this
 * cannot be optional: the work is credited under the licence it comes with.
 *
 * Two copies of this rule would drift the moment one of them changed, and the drift would be
 * invisible until somebody compared the page with the HTML. So the markup and the fixed sentence
 * live here once and both sides import them, and the records come from src/credits-practice.json -
 * edit that file and the next build changes the served HTML and the hydrated page together.
 *
 * The wording is fixed: a question is "developed with reference to" its source. It never says
 * adapted, because that is the one thing CC BY-NC-ND does not permit and 22 of the source pages are
 * under it. The bank's own section label is never printed; the page's own title is.
 */
export const PRACTICE_CREDIT_SENTENCE = 'NurseGulf question developed with reference to this source.';

const esc = (s) =>
  String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* The same markup src/practiceCredit.tsx renders, so the hydrated page does not replace what the
   HTML already said with something that looks different. */
export function practiceCardHtml(c) {
  return (
    `<li id="${esc(c.anchor)}" class="ui-card credit">` +
    '<p class="credit-what">Practice question source</p>' +
    `<h4 class="credit-who">${esc(c.title)}</h4>` +
    `<p class="credit-licence">${esc(c.creator)}</p>` +
    (c.copyright_notice ? `<p class="credit-line">${esc(c.copyright_notice)}</p>` : '') +
    `<p class="credit-line">Licence: <a href="${esc(c.licence_url)}" target="_blank" rel="noopener noreferrer">${esc(c.licence)}</a></p>` +
    `<p class="credit-note">${esc(PRACTICE_CREDIT_SENTENCE)}</p>` +
    `<a class="credit-link" href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">Read the source page</a>` +
    '</li>'
  );
}

export function practiceSourcesHtml(credits) {
  const pages = (credits && credits.pages) || [];
  if (!pages.length) return '';
  return (
    '<h2 class="credit-sec" id="practice-sources">Practice question sources</h2>' +
    '<p class="ui-note">Each practice question below that names a source was developed with reference to it. The work is credited here under the licence it comes with.</p>' +
    '<ul class="credit-list">' + pages.map(practiceCardHtml).join('') + '</ul>'
  );
}
