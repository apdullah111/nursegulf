/* ==========================================================================
   Credits  ·  Credits.tsx

   The one page on the site that carries attribution. Everywhere else is clean,
   because the licence on the 3D models asks for credit in a reasonable manner
   for the medium, and a linked page that names the work, the author and the
   licence is that. The alternative - a credit line under every page - is what
   the site had, and it is exactly what he asked not to have.

   The only way in is the footer (SiteFooter.tsx), on every page. A licence
   line that must be reproduced word for word goes in `line`, and it is written
   exactly as the licence states it, symbol included.

   Nothing on this page is decoration. Each entry names the thing, who made it,
   what licence it is under, and where it came from.
   ========================================================================== */

import ASSETS from '../public/credits/assets.json';
import BANK from '../public/interview/bank.json';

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
  carries_image?: boolean;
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

const IMAGES = (ASSETS as Asset[])
  .filter((a) => a.carries_image && a.source_url)
  .map((a) => ({ ...a, host: hostOf(a.source_url) }))
  .sort((a, b) => a.host.localeCompare(b.host) || a.hospital.localeCompare(b.hospital));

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
type Cited = { label: string; url: string; licence: string; sets: string[] };
const TERMS = /(cc\s*by|cc0|public domain|open government licen[cs]e|licen[cs]e|copyright|\u00a9|all rights|reuse|prohibit|duplication|terms unresolved)/i;
const licenceOf = (label: string): string => {
  for (const g of label.match(/\(([^()]*)\)/g) || []) if (TERMS.test(g)) return g.slice(1, -1);
  const loose = label.match(/(duplication or distribution prohibited|no reproduction|no reuse terms stated|terms not stated|all rights (?:owned and )?reserved|cc\s*by[^,;)]*|cc0|public domain)/i);
  return loose ? loose[0] : 'terms not recorded';
};
const CITED: Cited[] = (() => {
  const map = new Map<string, Cited>();
  const add = (s: any, setName: string) => {
    if (!s || typeof s.label !== 'string' || !s.label.trim()) return;
    const key = `${s.url || ''}|${s.label}`;
    const row = map.get(key) || { label: s.label, url: typeof s.url === 'string' ? s.url : '', licence: licenceOf(s.label), sets: [] };
    if (!row.sets.includes(setName)) row.sets.push(setName);
    map.set(key, row);
  };
  for (const c of ((BANK as any).collections || [])) {
    const setName = String(c.name || c.id);
    for (const it of c.items || []) add(it.source, setName);
    /* A reported question carries its own source on the question, not on a card item, and a set can
       have some questions sourced and some not. Read both paths; add() ignores a question with none,
       so a half-sourced set gains rows as the sources arrive and never a row with an empty label. */
    for (const g of c.reported || []) for (const q of g.questions || []) add(q && q.source, setName);
    if (c.hiring) add(c.hiring.source, setName);
    for (const n of c.notes || []) add(n && n.source, setName);
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
})();

export function Credits() {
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
      {BY_HOST.map((g) => (
        <section key={g.host} className="credit-src">
          <h3 className="credit-host">{g.host}</h3>
          <ul className="credit-list">
            {g.rows.map((a) => (
              <li key={a.hospital + a.kind} className="ui-card credit">
                <p className="credit-what">{KIND_LABEL[a.kind || ''] || 'Image'}</p>
                <h4 className="credit-who">{a.hospital}</h4>
                <p className="credit-licence">{TYPE_LABEL[a.source_type || ''] || 'a published source'}</p>
                <a className="credit-link" href={a.source_url as string} target="_blank" rel="noopener noreferrer">
                  {g.host}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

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
