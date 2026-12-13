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

import { CREDITS_LEDGER } from './generated/credits-ledger';
import BANK from './generated/interview-bank.json';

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

/* Every row here is a pairing the record proves: the row's image is the file this card renders, and
   that file is on disk. scripts/credits-ledger.mjs computes it and scripts/check-credits-ledger.mjs
   checks it before the build; the page does not decide, it renders. */
const IMAGES = (CREDITS_LEDGER as unknown as Asset[])
  .filter((a) => a.credit_kind === 'image' && a.source_url)
  .map((a) => ({ ...a, host: hostOf(a.source_url) }))
  .sort((a, b) => a.host.localeCompare(b.host) || a.hospital.localeCompare(b.hospital));

/* The rest: cards that show photographs while the row's own image cannot be tied to one of them.
   The site re-encodes every photograph under its collection's name, so the original filename is not
   in the rendered path and no pairing can be proved. Crediting the collection is true - it did
   contribute photographs to this site - and it gives the licence holder the credit they are owed
   without asserting which file is which. */
type CollectionCredit = { collection: string; hospital: string; hosts: string[]; rows: number };
const COLLECTION_CREDITS: CollectionCredit[] = (() => {
  const by = new Map<string, { hospital: string; hosts: Set<string>; rows: number }>();
  for (const a of CREDITS_LEDGER as unknown as Asset[]) {
    if (a.credit_kind !== 'collection') continue;
    const key = a.collection || a.hospital;
    const held = by.get(key) || { hospital: a.hospital, hosts: new Set<string>(), rows: 0 };
    held.rows += 1;
    const h = hostOf(a.source_url);
    if (h) held.hosts.add(h);
    by.set(key, held);
  }
  return [...by.entries()]
    .map(([collection, v]) => ({ collection, hospital: v.hospital, hosts: [...v.hosts].sort(), rows: v.rows }))
    .sort((a, b) => a.hospital.localeCompare(b.hospital));
})();

const BY_HOST: { host: string; rows: typeof IMAGES }[] = [];
for (const row of IMAGES) {
  const last = BY_HOST[BY_HOST.length - 1];
  if (last && last.host === row.host) last.rows.push(row);
  else BY_HOST.push({ host: row.host, rows: [row] });
}

/* Every document the interview pages state a fact from. The pages themselves carry no source line,
   by the owner's rule, so this is where a reader can check a claim: the document, its terms, where
   to read it, and the sets it stands behind. Read from the bank at build time, so a document that
   arrives with a new set appears here without a second edit. */
/* One reader, shared with scripts/prerender.mjs, so the rows in the served HTML and the rows React
   renders cannot drift apart. */
import { citedDocuments, hostNoteFor } from '../scripts/credits-sources.mjs';
const CITED = citedDocuments(BANK) as { label: string; url: string; licence: string; sets: string[] }[];

import note from './credits-note.json';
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
        <p className="ui-kicker">Credits</p>
        <h1 className="ui-title">What this site is built on</h1>
        <p className="ui-lede">
          The models, the typefaces and the icons, each with the licence it comes under and where it
          came from. Everything else here was written and drawn for NurseGulf.
        </p>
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
      {BY_HOST.map((g) => (
        <section key={g.host} className="credit-src">
          <h3 className="credit-host">{g.host}</h3>
          <ul className="credit-list">
            {g.rows.map((a) => (
              <li key={a.hospital + a.kind} className="ui-card credit">
                <p className="credit-what">{KIND_LABEL[a.kind || ''] || 'Image'}</p>
                <h4 className="credit-who">{a.hospital}</h4>
                <p className="credit-licence">{TYPE_LABEL[a.source_type || ''] || 'a published source'}</p>
                <p className="credit-line">
                  {(a as any).licence_short?.trim() || (a as any).licence?.trim() || 'No licence stated on the source'}
                </p>
                <a className="credit-link" href={a.source_url as string} target="_blank" rel="noopener noreferrer">
                  {g.host}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {COLLECTION_CREDITS.length ? (
        <section className="credit-src">
          <h2 className="credit-sec">Photographs credited by collection</h2>
          <p className="ui-note">
            These cards show photographs, and the record cannot say which of their files came from
            which page: each photograph is stored under its collection's name, so the publisher's
            filename is not kept. The collection is credited here rather than a specific image,
            because naming one would be a guess and leaving it out would leave a photographer
            uncredited.
          </p>
          <ul className="credit-list">
            {COLLECTION_CREDITS.map((c) => (
              <li key={c.collection} className="ui-card credit">
                <p className="credit-what">Photographs</p>
                <h4 className="credit-who">{c.hospital}</h4>
                <p className="credit-licence">
                  {c.rows} photograph{c.rows === 1 ? '' : 's'} from {c.hosts.length
                    ? c.hosts.join(', ')
                    : 'a source named on the card'}
                </p>
                <p className="credit-line">
                  The specific image behind each file is not recorded on this site.
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
            <h4 className="credit-who">{d.label}</h4>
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
