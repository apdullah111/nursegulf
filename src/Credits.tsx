/* ==========================================================================
   Credits  ·  Credits.tsx

   The page that carries attribution in full. The licence on the 3D models asks for credit in a
   reasonable manner for the medium, and a linked page that names the work, the author and the
   licence is that. The CC-licensed practice questions are the exception to "nothing elsewhere":
   CC BY requires the credit where the reader meets the material, so each such question prints one
   line (practiceCredit.tsx) that links to its entry in the Practice question sources section below.
   Everything else is credited here only, not under every page.

   The only way in is the footer (SiteFooter.tsx), on every page. A licence
   line that must be reproduced word for word goes in `line`, and it is written
   exactly as the licence states it, symbol included.

   Nothing on this page is decoration. Each entry names the thing, who made it,
   what licence it is under, and where it came from.
   ========================================================================== */

import { CREDITS_LEDGER, CARD_CREDITS } from './generated/credits-ledger';
// THE ROWS, NOT THE BANK. Until 26 Dec 2026 this imported ./generated/interview-bank.json - 2.08 MB -
// and called citedDocuments() at module scope, so every visitor to this page downloaded and parsed
// the whole interview bank to render a table of 531 rows. The credits chunk measured 2,155,177 bytes
// decoded on the served bytes that day and the route's largest paint was 4,120 ms against 3,500 ms for
// every other route. scripts/credits-cited.mjs writes citedDocuments()'s output at build time, from the
// same reader the prerender uses, so the page and the served HTML still cannot disagree.
import CITED_ROWS from './generated/credits-cited.json';

type Entry = {
  what: string;
  who: string;
  licence: string;
  href: string;
  linkText: string;
  note?: string;
  /* The attribution line the licence requires, written exactly as the licence
     states it. Not a summary of the licence: the words and the symbols. */
  line?: string;
};

export const ENTRIES: Entry[] = [
  {
    what: '3D anatomy models',
    who: 'BodyParts3D, The Database Center for Life Science',
    licence: 'CC Attribution 4.0 International',
    href: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html',
    linkText: 'dbarchive.biosciencedbc.jp/bodyparts3d',
    line: 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International',
    note: 'The heart on the landing page, and the kidney, lung and vessel pieces in the study sections, are built from these meshes. The geometry is as published; the colour, material and lighting were made here.',
  },
  {
    what: 'Typefaces',
    who: 'Inter and Plus Jakarta Sans',
    licence: 'SIL Open Font License 1.1',
    href: 'https://fontsource.org/',
    linkText: 'fontsource.org',
    note: 'Both are self-hosted with the site, so no request leaves for a font service.',
  },
  {
    what: 'Interface icons',
    who: 'Tabler Icons',
    licence: 'MIT',
    href: 'https://tabler.io/icons',
    linkText: 'tabler.io/icons',
  },
];

/* The hospital photographs and logos on the interview pages are the hospitals' own published
   images, not stock. No credit line sits on those pages, so the attribution lives here with the
   rest of it: one entry per hospital, naming the image and where it came from. */
/* The hospital images on the interview pages are the hospitals' own published pictures, not stock,
   and the roster keeps the record of every one of them: what it is, which page it came from, what
   kind of source that page is, and whether it is still cleared to show. The page reads that record
   directly instead of holding a second, hand-written copy of it, so a withdrawn image leaves this
   page the moment the record drops it. Grouped by the domain it came from, because a reader
   checking a picture wants to know whose site it was on, not which page of ours it appears on. */
/* One block per card that shows a picture, and inside it a list rather than a single string: the
   card's own credit for every picture it shows, then every source the ledger holds for that
   collection which the card does not already name. Cleveland Clinic shows thirteen photographs, so
   its block carries thirteen credits; a block with nothing recorded carries the sentence that says
   so. The acceptance test in scripts/check-credits-ledger.mjs fails the build if a block drops a
   source, if a photograph renders without its credit, if a ledger host goes missing, or if a block
   with no source loses its sentence. */
type CardCreditEntry = { kind: string; text: string; href: string };
type CardCredit = { collection: string; hospital: string; kind: string; file: string; entries: CardCreditEntry[]; note: string };

type Asset = {
  hospital: string;
  kind?: string;
  source_type?: string | null;
  source_url?: string | null;
  credit_kind?: string;
  collection?: string;
  carried_because?: string;
};

const TYPE_LABEL: Record<string, string> = {
  hospital: 'the hospital\u2019s own site',
  operator: 'the operator\u2019s site',
  government: 'a government source',
  news: 'a news source',
  repository: 'a media repository',
};

const KIND_LABEL: Record<string, string> = {
  photo: 'Photograph',
  logo: 'Logo',
  logo_alt: 'Logo',
  interior: 'Interior photograph',
};

const hostOf = (url?: string | null): string =>
  url ? url.replace(/^https?:\/\//, '').split('/')[0] : '';

/* Every document the interview pages state a fact from. The pages themselves carry no source line,
   by the owner's rule, so this is where a reader can check a claim: the document, its terms, where
   to read it, and the sets it stands behind. Read from the bank at build time, so a document that
   arrives with a new set appears here without a second edit. */
/* One reader, shared with scripts/prerender.mjs, so the rows in the served HTML and the rows React
   renders cannot drift apart. */
import { hostNoteFor } from '../scripts/credits-sources.mjs';
const CITED = CITED_ROWS as { label: string; url: string; licence: string; sets: string[] }[];

import note from './credits-note.json';
/* The page's own hero, in one file: the prerender writes the same words into the served document so the
   largest paint can land with the first paint instead of waiting for this component to mount. */
import HERO from './credits-hero.json';
import { PracticeSources } from './practiceCredit';
import { useEffect } from 'react';

export function Credits() {
  /* A credit link from a question lands on its entry: the page is rendered by the app after load, so
     the browser's own jump to the fragment has nothing to find yet. */
  useEffect(() => {
    const id = decodeURIComponent((window.location.hash || '').replace(/^#/, ''));
    if (!id) return;
    const t = window.setTimeout(() => { document.getElementById(id)?.scrollIntoView({ block: 'start' }); }, 60);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <>
      <div className="ui-head">
        <p className="ui-kicker">{HERO.kicker}</p>
        <h1 className="ui-title">{HERO.title}</h1>
        <p className="ui-lede">{HERO.lede}</p>
      </div>

      <ul className="credit-list">
        {ENTRIES.map((e) => (
          <li key={e.what} className="ui-card credit">
            <p className="credit-what">{e.what}</p>
            <h2 className="credit-who">{e.who}</h2>
            <p className="credit-licence">{e.licence}</p>
            {e.line && <p className="credit-line">{e.line}</p>}
            {e.note && <p className="credit-note">{e.note}</p>}
            <a className="credit-link" href={e.href} target="_blank" rel="noopener noreferrer">
              {e.linkText}
            </a>
          </li>
        ))}
      </ul>

      <h2 className="credit-sec">Hospital images on the interview pages</h2>
      <p className="ui-note">{note.thinCard}</p>
      {/* One line for every card that shows a picture, taken from the card itself. A card whose
          source is not recorded still appears, saying so: a list that silently omits the ones we could
          not source reads as complete, which is worse than one that admits the gap. The acceptance
          test in scripts/check-credits-ledger.mjs fails the build if these two counts diverge. */}
      <ul className="credit-list">
        {(CARD_CREDITS as CardCredit[]).map((c) => {
          const mixed = new Set(c.entries.map((e) => e.kind)).size > 1;
          return (
          <li key={c.collection + c.kind} className="ui-card credit" data-credit-card={c.kind} data-credit-collection={c.collection}>
            {/* The block's own label already says Photograph or Logo, so a line repeats it only when
                the block mixes kinds - an interior shot inside a set of photographs. */}
            <p className="credit-what">{c.kind === 'logo' ? 'Logo' : 'Photograph'}</p>
            <h3 className="credit-who">{c.hospital}</h3>
            {c.entries.length ? (
              <ul className="credit-sources">
                {c.entries.map((e, i) => (
                  <li key={i} className="credit-source" data-credit-entry="">
                    {mixed ? <><span className="credit-kind">{e.kind}</span>{' '}</> : null}
                    {e.href ? (
                      <a className="credit-href" href={e.href} target="_blank" rel="noopener noreferrer">{e.text}</a>
                    ) : (
                      e.text
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="credit-line credit-unrecorded">{c.note}</p>
            )}
          </li>
          );
        })}
      </ul>

      <PracticeSources />

      <h2 className="credit-sec">Documents cited on the interview pages</h2>
      <p className="ui-note">
        The interview pages carry no source line, so this is where every document behind them is
        named: its terms, where to read it, and the sets it stands behind. It is built from the bank,
        so a document that arrives with a new set appears here with it.
      </p>
      <ul className="credit-list">
        {CITED.map((d) => (
          <li key={d.label + d.url} className="ui-card credit">
            <p className="credit-what">Document</p>
            <h3 className="credit-who">{d.label}</h3>
            <p className="credit-licence">{d.licence}</p>
            <p className="credit-note">Cited by: {d.sets.join(', ')}</p>
            {d.url ? (
              <a className="credit-link" href={d.url} target="_blank" rel="noopener noreferrer">
                {d.url.replace(/^https?:\/\//, '').split('/')[0]}
              </a>
            ) : null}
            {hostNoteFor(d.url, (note as { hostNotes?: Record<string, string> }).hostNotes) ? (
              <p className="credit-host-note">{hostNoteFor(d.url, (note as { hostNotes?: Record<string, string> }).hostNotes)}</p>
            ) : null}
          </li>
        ))}
      </ul>

      <p className="ui-note">
        The question bank, the pathway pages, the illustrations and the figures on the empty states
        were made for this site. No stock photography is used anywhere.
      </p>
    </>
  );
}
