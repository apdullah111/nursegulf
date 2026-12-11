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

export const PracticeSources = () => (
  <>
    <h2 className="credit-sec" id="practice-sources">Practice question sources</h2>
    <p className="ui-note">
      Each practice question below that names a source was developed with reference to it. The work
      is credited here under the licence it comes with.
    </p>
    <ul className="credit-list">
      {PAGES.map((c) => (
        <li key={c.anchor} id={c.anchor} className="ui-card credit">
          <p className="credit-what">Practice question source</p>
          <h4 className="credit-who">{c.title}</h4>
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
