import CREDITS from './credits-practice.json';

/* The credit a practice item carries where a reader sees it. One record per source page, joined to
   the item by id (src/credits-practice.json, from the curated credits file). The wording is fixed:
   the item is "developed with reference to" the source. It never says adapted, because that is the
   one thing CC BY-NC-ND does not permit and 22 of the source pages are under it. The bank's own
   section label is never printed; the page's own title is. */
export type PracticeCreditRec = { anchor: string; title: string; creator: string; copyright_notice: string | null; licence: string; licence_url: string; source_url: string };
const PAGES = CREDITS.pages as PracticeCreditRec[];
const BY_ITEM = CREDITS.by_item as Record<string, number>;
const BASE = (import.meta as any).env?.BASE_URL || '/';

export const practiceCreditOf = (id: string): PracticeCreditRec | null => {
  const at = BY_ITEM[id];
  return typeof at === 'number' ? PAGES[at] || null : null;
};

/* The sentence lives in src/credits-practice.mjs, which scripts/prerender.mjs imports to write the
   same cards into the served HTML. One copy, so the static block and the hydrated page cannot say
   different things. */
import { PRACTICE_CREDIT_SENTENCE } from './credits-practice.mjs';
export { PRACTICE_CREDIT_SENTENCE };

export function PracticeCredit({ id }: { id: string }) {
  const c = practiceCreditOf(id);
  if (!c) return null;
  return (
    <p className="note expl-src" data-practice-credit="">
      <a href={`${BASE}credits/#${c.anchor}`}>{c.title}</a>, {c.creator} ({c.licence}).{' '}
      {PRACTICE_CREDIT_SENTENCE}{' '}
      <a href={`${BASE}credits/#practice-sources`}>Sources and licences</a>
    </p>
  );
}

/* The other tier, and the one that has to be said out loud: an item written in-house has no external
   source, so nothing is credited for it and nothing is linked. The line states that rather than
   leaving a reader to infer a citation from silence. It is a statement about the item and never a
   citation-shaped line: no link, no title, no licence.
   It used to read "written in-house to the SNLE blueprint", which claimed an alignment on every
   uncited item including the NCLEX-RN ones. Nothing establishes that alignment per item, so the line
   now says only what is true of all of them: in-house, no external source. */
export const IN_HOUSE_LINE = 'Written in-house. This question has no external source.';

export function InHouseNote() {
  return (
    <p className="note expl-src" data-practice-inhouse="">
      {IN_HOUSE_LINE}
    </p>
  );
}

export const PracticeSources = () => (
  <>
    <h2 className="credit-sec" id="practice-sources">Practice question sources</h2>
    <p className="ui-note">
      Each practice question below that names a source was developed with reference to it. The work
      is credited here under the licence it comes with. Most practice questions are not from a
      published source at all: they were written in-house, and the question says so where it is
      answered.
    </p>
    <ul className="credit-list">
      {PAGES.map((c) => (
        <li key={c.anchor} id={c.anchor} className="ui-card credit">
          <p className="credit-what">Practice question source</p>
          <h3 className="credit-who">{c.title}</h3>
          <p className="credit-licence">{c.creator}</p>
          {c.copyright_notice ? <p className="credit-line">{c.copyright_notice}</p> : null}
          <p className="credit-line">
            Licence: <a href={c.licence_url} target="_blank" rel="noopener noreferrer">{c.licence}</a>
          </p>
          <p className="credit-note">{PRACTICE_CREDIT_SENTENCE}</p>
          <a className="credit-link" href={c.source_url} target="_blank" rel="noopener noreferrer">Read the source page</a>
        </li>
      ))}
    </ul>
  </>
);
