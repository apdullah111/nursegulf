/* The one line an item's citation becomes on the page.

   The bank carries a source block on the items written from a published text:
   { title, url, section, licence, grounds, adaptation }. Three things have to agree about it, and
   they have disagreed before. The loader built each item field by field and did not copy this one,
   so a citation that was in the data reached the view as undefined and the page said nothing; the
   interview bank has the matching failure in the other direction, 14 items whose source field held
   a copy of the question, so the view found no label and rendered nothing while the page said every
   item says where it came from.

   So the rule lives here. The loader calls it, the view renders what it returns, and
   scripts/source-line-test.mjs asserts it over the whole bank and fails on a source that cannot
   become a line. An item with no source returns null and renders nothing at all - not an empty
   line, not a placeholder - because a gap printed on every unsourced item would tell the reader
   the bank is unfinished on every question they open. */

/* Two shapes, because the bank has two: most items carry `source`, one object; grid items carry
   `sources`, an array of the same objects, because one grid screen can be written from more than one
   text. Both are read here so the loader, the view and the check agree about what an item declares,
   and a shape neither of them knows is counted as declared and produces nothing - which is what
   makes the check fail instead of the page going quiet.

   `declaredSourceCount` is what the data says should appear; `sourceLines` is what can appear. The
   test compares the two per item and names the id when they differ. */
export function sourceLines(item) {
  if (!item || typeof item !== 'object') return [];
  const out = [];
  const one = sourceLine(item.source);
  if (one) out.push(one);
  if (Array.isArray(item.sources)) {
    for (const e of item.sources) {
      const l = sourceLine(e);
      if (l) out.push(l);
    }
  }
  return out;
}

export function declaredSourceCount(item) {
  if (!item || typeof item !== 'object') return 0;
  let n = 0;
  if (item.source != null) n += 1;
  if (Array.isArray(item.sources)) n += item.sources.length;
  else if (item.sources != null) n += 1; // a shape nobody knows still declares one, and must fail
  return n;
}

/* Most of the bank is CC BY 4.0. A licence is named on the line only when it differs, because the
   licence that differs is the one a reader must not miss and the default is noise. */
export const DEFAULT_LICENCE = 'CC BY 4.0';

const text = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const isUrl = (u) => /^https?:\/\//i.test(text(u));

/* Some items carry a sentence in the licence field rather than a licence: "StatPearls is distributed
   under CC BY-NC-ND 4.0; the item cites the facts and does not reproduce the article's text or
   questions." That sentence is the right thing to keep in the data - it records what the item does
   and does not do - and the wrong thing to print on a line under an explanation. So the line names
   the licence itself and nothing else. */
export function shortLicence(v) {
  const s = text(v);
  if (!s) return '';
  const cc = s.match(/CC BY(?:-[A-Z]{2})*\s*\d(?:\.\d)?/i);
  if (cc) return cc[0].toUpperCase().replace(/\s+/g, ' ');
  if (/public domain/i.test(s)) return 'Public domain';
  const first = s.split(/[;.]| - /)[0].trim();
  return first.length > 40 ? `${first.slice(0, 39).trim()}...` : first;
}

/* The titles in this bank carry the publisher in a trailing bracket: "(WisTech Open / Open RN,
   Chippewa Valley Technical College)", "(StatPearls, NCBI Bookshelf NBK470270)", "(CDC)". At 113
   characters of title at the median, that bracket is the difference between a line a reader takes in
   at a glance and a paragraph under every explanation, so the line shows the work and its section
   and the bracket stays in the data. The full title is still on the link as a tooltip. */
export function displayTitle(title) {
  const t = text(title);
  const cut = t.replace(/\s*\([^()]*\)\s*$/, '').trim();
  return cut || t;
}

/* The section field names the topic, and the title often names it too in other words: the title
   "section 2.2 Health, Wellness, and Disease Prevention" and the section "Health Promotion and
   Disease Prevention" are the same subject, and printing both reads like a stutter. A section whose
   words are mostly already in the title is dropped; one that adds something is kept. */
function sectionAlreadyNamed(title, section) {
  const t = title.toLowerCase();
  if (t.includes(section.toLowerCase())) return true;
  const words = section.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  if (!words.length) return false;
  const hits = words.filter((w) => t.includes(w)).length;
  return hits / words.length >= 0.75;
}

export function sourceLine(raw) {
  /* Anything that is not a plain object cannot become a line. A list, a string or a number in this
     field is a data defect, and the test names it rather than letting the view render nothing. */
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fullTitle = text(raw.title ?? raw.label);
  if (!fullTitle) return null;
  const title = displayTitle(fullTitle);
  const section = text(raw.section);
  const licence = shortLicence(raw.licence ?? raw.license);
  const url = isUrl(raw.url) ? text(raw.url) : '';
  /* A section the title already names is not printed twice: the titles here read "Nursing Health
     Promotion, section 2.2 Health, Wellness, and Disease Prevention (WisTech Open / Open RN)" and
     the section field is the topic those pages cover. */
  const showSection = Boolean(section) && !sectionAlreadyNamed(title, section);
  const showLicence = Boolean(licence) && licence !== DEFAULT_LICENCE;
  return {
    title,
    fullTitle,
    url,
    section: showSection ? section : '',
    licence: showLicence ? licence : '',
    line: `${title}${showSection ? `, ${section}` : ''}${showLicence ? ` (${licence})` : ''}`,
  };
}
