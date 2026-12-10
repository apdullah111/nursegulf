/**
 * How much text a served page carries inside #root, for the guards that refuse to publish a thin page.
 *
 * Why this is its own module: the two guards in scripts/prerender.mjs that ask this question used to
 * answer it two different ways, and one of them had quietly stopped being a test of anything.
 *
 *   * The empty-#root guard (over BLOCK_ROUTES) stripped the inline scripts and the tags, and asked
 *     whether anything was left. That was true when a page with no block served an empty #root. Then
 *     the founder footer went into #root on every app route, so #root is never empty: the guard could
 *     not fire, its "serve an empty #root" message could not print, and a route whose block silently
 *     came back '' shipped with a footer and nothing else while the guard reported nothing.
 *   * The thin-content guard (over APP_ROUTES_WITH_CONTENT) stripped the scripts and the footer as
 *     well, which is the right question: what does this page say that a crawler would read as the
 *     page's own content?
 *
 * One function, the second question, both guards. The footer is stripped because it is the same
 * sentence on every page and it is not content; the inline scripts are stripped because the shell
 * carries a JSON summary before </body> and a naive read picks it up as text.
 */

/** 149 is the shortest block that is genuinely a page's own content: /credits/ at 149 characters.
 *  It was lowered from 206 to 149 on that page, because a floor set above a real page fails a
 *  deploy over prose rather than over a defect.
 *
 *  What this measures and what it does not: length is a proxy for "this page has content of its own",
 *  not the thing itself, and a proxy calibrated to today's shortest page is a proxy fitted to the
 *  answer. A page that arrives with 149 characters of filler will pass. When that happens the honest
 *  response is to look at the page, not to raise the floor again. */
export const MIN_CONTENT_TEXT = 149;

/** The text inside #root with the inline scripts, the footer and the tags removed. '' when the page
 *  serves nothing of its own, which is what both guards are asking about. */
export function rootOwnText(html) {
  const s = String(html || '');
  const at = s.indexOf('<div id="root">');
  if (at < 0) return '';
  const after = s.slice(at + '<div id="root">'.length).split('</body>')[0];
  return after
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* One page did not answer to this measurement and was not "fixed" to satisfy it: /team/ is a static
   file whose lede and heading are in the served HTML, but the ten names used to come from roster.js
   at runtime, and the lede sits outside the block this counter measures, so contentWords() read that
   page as 0. The roster is gone - the page carries one card and no names beyond the founder's - so
   the page now says only what its own HTML says. The note stays because the reason the page is
   exempt from the counter predates the roster and outlives it. */

/** The page's own text with the navigation stripped as well: the footer is one sentence on every
 *  page, and a list of links to sibling pages is not the page saying anything about itself. Used by
 *  the word gate (scripts/check-page-words.mjs), which must not let a nav carry a thin page over its
 *  floor. Everything else is the same question rootOwnText asks, so the two cannot drift. */
export function contentText(html) {
  const s = String(html || '');
  const at = s.indexOf('<div id="root">');
  if (at < 0) return '';
  const after = s.slice(at + '<div id="root">'.length).split('</body>')[0];
  return after
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/g, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words in the page's own text. A word is a run of letters or digits, so a separator like "·" or an
 *  em dash between two clauses is not counted as a word and a number like "549" is. */
export function contentWords(html) {
  const text = contentText(html);
  if (!text) return 0;
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'\u2019-]*/gu) || []).length;
}
