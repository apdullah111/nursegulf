/* ==========================================================================
   Credits  ·  Credits.tsx

   The one page on the site that carries attribution. Everywhere else is clean,
   because the licence on the 3D models asks for credit in a reasonable manner
   for the medium, and a linked page that names the work, the author and the
   licence is that. The alternative - a credit line under every page - is what
   the site had, and it is exactly what he asked not to have.

   Nothing on this page is decoration. Each entry names the thing, who made it,
   what licence it is under, and where it came from.
   ========================================================================== */

type Entry = {
  what: string;
  who: string;
  licence: string;
  href: string;
  linkText: string;
  note?: string;
};

const ENTRIES: Entry[] = [
  {
    what: '3D anatomy models',
    who: 'Human Reference Atlas, CCF 3D Reference Object Library',
    licence: 'CC BY 4.0',
    href: 'https://github.com/hubmapconsortium/ccf-3d-reference-object-library',
    linkText: 'github.com/hubmapconsortium',
    note: 'The heart on the landing page and the specimen pieces are built from these meshes, unmodified apart from colour and lighting.',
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
            {e.note && <p className="credit-note">{e.note}</p>}
            <a className="credit-link" href={e.href} target="_blank" rel="noopener noreferrer">
              {e.linkText}
            </a>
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
