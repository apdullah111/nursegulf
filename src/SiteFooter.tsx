/* ==========================================================================
   SiteFooter  ·  SiteFooter.tsx

   The bottom of every page: About, the privacy note and the credits page, and
   nothing else. No attribution is written here - the credits page this footer
   opens is the one place on the site that carries it.

   Markup and CSS only. No image, no icon font, no request of its own: the mark
   is the header's gradient tile with the same heartbeat drawn inline, and the
   styles are the .foot block in style.css built from the site's tokens. The
   prerendered pages carry this same markup through prerender.tsx, so a page
   served with scripts off still reaches both links.
   ========================================================================== */

const BASE = import.meta.env.BASE_URL; // '/nursegulf/', trailing slash

export function SiteFooter() {
  return (
    <footer className="foot">
      <div className="foot-in">
        <a className="foot-brand" href={BASE}>
          <span className="foot-mark" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19.5 13.572l-7.5 7.428l-2.896 -2.868m-6.117 -8.104a5 5 0 0 1 9.013 -3.022a5 5 0 1 1 7.5 6.572" />
              <path d="M3 13h2l2 3l2 -6l1 3h3" />
            </svg>
          </span>
          <span className="foot-name">NurseGulf</span>
        </a>
        <p className="foot-line">Nursing exam practice for the Gulf and NCLEX tracks.</p>
        <p className="foot-founder">Abdullah Hassan — Founder, NurseGulf</p>
        {/* The mailbox the site answers from. The address is the link's own text, so a reader can
            read it and copy it, not only tap it, and the line says what it is for. */}
        <p className="foot-line">Questions about the site go to <a href="mailto:nursegulf@mailfence.com">nursegulf@mailfence.com</a>.</p>
        <nav className="foot-links" aria-label="Site">
          <a href={`${BASE}about/`}>About</a>
          <a href={`${BASE}privacy`}>Privacy</a>
          <a href={`${BASE}credits/`}>Credits</a>
        </nav>
      </div>
    </footer>
  );
}
