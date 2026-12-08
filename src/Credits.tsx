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
const HOSPITAL_IMAGES: Entry[] = [
  {
    what: 'Hospital photograph and logo',
    who: 'Aswan Heart Centre — Magdi Yacoub Foundation',
    licence: 'Published by the hospital',
    href: 'https://myf-egypt.org/uploads/MainSlider/8newbannerdesktop.jpg',
    linkText: 'myf-egypt.org',
    note: 'The photograph and the logo on the Magdi Yacoub interview page are from the foundation\u2019s own site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'Al Nas Hospital',
    licence: 'Published by the hospital',
    href: 'https://alnas-hospital.com/storage/1131/01M5CQ3YHAZBFXWKNF1KSXX82H.jpg',
    linkText: 'alnas-hospital.com',
    note: 'The photograph and the logo on the Al Nas interview page are from the hospital\u2019s own site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'Saudi German Hospital — Cairo',
    licence: 'Published by the hospital',
    href: 'https://sgheg.com/images/about/Cairo-min_result.webp',
    linkText: 'sgheg.com',
    note: 'The photograph and the logo on the Saudi German interview page are from the hospital group\u2019s own site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'Dar Al Fouad Hospital',
    licence: 'Published by the hospital',
    href: 'https://daralfouadnasrcity.alameda-hc.com/wp-content/uploads/sites/3/2024/02/DSC_3077-1-scaled.jpg',
    linkText: 'daralfouadnasrcity.alameda-hc.com',
    note: 'The photograph and the logo on the Dar Al Fouad interview page are from the hospital\u2019s own site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'Cleopatra Hospital — Heliopolis',
    licence: 'Published by the hospital group',
    href: 'https://cleopatrahospitals.com/media/qcxjlaq4/chg-irp-fy2025.pdf',
    linkText: 'cleopatrahospitals.com',
    note: 'The photograph on the Cleopatra interview page is from the group\u2019s published annual report, and the logo from its site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'King Faisal Specialist Hospital & Research Centre',
    licence: 'Published by the hospital',
    href: 'https://www.kfshrc.edu.sa/-/media/kfsh-media-team/doubles-robotic-surgeries.jpeg',
    linkText: 'kfshrc.edu.sa',
    note: 'The photograph and the logo on the KFSH&RC page are from the hospital\u2019s own site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'King Fahad Medical City',
    licence: 'Published by the hospital',
    href: 'https://www.kfmc.med.sa/EN/HomeSlider/12.jpg',
    linkText: 'kfmc.med.sa',
    note: 'The photograph and the logo on the King Fahad Medical City page are from the hospital\u2019s own site.',
  },
  {
    what: 'Hospital photograph and logo',
    who: 'As-Salam International Hospital',
    licence: 'Published by the hospital',
    href: 'https://assalammaadi.alameda-hc.com/wp-content/uploads/sites/11/2024/03/760.jpg',
    linkText: 'assalammaadi.alameda-hc.com',
    note: 'The photograph and the logo on the As-Salam interview page are from the hospital\u2019s own site.',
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
            {e.line && <p className="credit-line">{e.line}</p>}
            {e.note && <p className="credit-note">{e.note}</p>}
            <a className="credit-link" href={e.href} target="_blank" rel="noopener noreferrer">
              {e.linkText}
            </a>
          </li>
        ))}
      </ul>

      <h2 className="credit-sec">Hospital images on the interview pages</h2>
      <ul className="credit-list">
        {HOSPITAL_IMAGES.map((e) => (
          <li key={e.who} className="ui-card credit">
            <p className="credit-what">{e.what}</p>
            <h3 className="credit-who">{e.who}</h3>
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
