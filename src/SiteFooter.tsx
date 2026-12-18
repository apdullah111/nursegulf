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

import { ROUTE_NAMES } from './routes';

const BASE = import.meta.env.BASE_URL; // '/nursegulf/', trailing slash

/* The founder line and the address come from src/site-facts.json, which the build-time writers
   (scripts/prerender.mjs and scripts/drug-shell.mjs) read too. They used to be typed in three
   places and had drifted: the app said "Founder, NurseGulf" while every prerendered page said
   "Founder & CEO, NurseGulf". One string, one source, so they cannot disagree again. */
import siteFacts from './site-facts.json';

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
        <p className="foot-founder">{siteFacts.founder}</p>
        {/* The mailbox the site answers from. The address is the link's own text, so a reader can
            read it and copy it, not only tap it, and the line says what it is for. */}
        <p className="foot-line">Questions about the site go to <a href="mailto:nursegulf.eg@gmail.com">nursegulf.eg@gmail.com</a>.</p>
        {/* THE SECTIONS, IN THE FOOTER AND NOT AT THE TOP. They were in a top-of-page static nav that
            the home page did not style, so on the home page the links were present in the markup and
            dark-on-dark - present for a crawler and invisible to a reader, which is exactly the pattern
            search engines treat as hidden text. A footer nav is an ordinary pattern, it is visible, and
            it keeps the top of the page identical between the static markup and the app. /drugs/ is the
            one that matters: 139 pages whose only inbound link was inside a JavaScript-rendered panel. */}
        {/* THE CLICK IS ROUTED IN THE APP, THE HREF IS THERE FOR EVERYONE ELSE. These are real anchors, so a
            crawler follows them, a no-scripts reader follows them, and a middle-click or a cmd-click opens a new
            tab - the browser does that itself and we do not touch it. But a plain left click in the app must not
            reload the document: the app is client-rendered, and a full load throws away the bundle, the open
            question and the reader's place. So the plain click is intercepted, the address is pushed with the
            history API, and a popstate tells the app's own listener to re-read the route - the same path the back
            button takes. Modified clicks fall through untouched. */}
        <nav className="foot-nav" aria-label="Sections" onClick={(e) => {
          const a = (e.target as HTMLElement).closest('a');
          if (!a) return;
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
          const href = a.getAttribute('href');
          if (!href || !href.startsWith('/')) return;
          /* ONLY A ROUTE THE APP KNOWS IS ROUTED CLIENT-SIDE. /drugs/ and /forms/ are static pages the app
             has no route for: intercepting them pushed the address and rendered the app's not-found page
             over a page that exists. Measured on the served build - the marker survived the click and the
             title became "Page not found". Those links must be a real navigation. */
          const seg = href.slice(BASE.length).replace(/\/+$/, '').split('/')[0];
          if (!ROUTE_NAMES.has(seg)) return;
          e.preventDefault();
          if (location.pathname !== href) history.pushState({}, '', href);
          window.dispatchEvent(new PopStateEvent('popstate'));
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }}>
          {/* Pathways and the forms mirror were reachable from the home page only through the top nav, so
              moving that nav to the footer dropped them off the front door's crawl graph - measured: the
              served home page went from 35 distinct internal hrefs to 29, and these two were among the
              six that went. The four pathway pages hang off /pathways/, one hop further, which is where
              a hub belongs. */}
          {/* THE THREE SECTIONS THE SITE EXISTS FOR. Study, Practice and Mock exam were in no list a
              reader sees: not this footer, not the home page. The only way a student reached Practice
              was one hop through the drug library's header, past 139 pages of pharmacology. Measured
              before the change: /practice/ had 152 inbound links and every one of them came from the
              drug library or from Study, and none from the front door. */}
          <a href={`${BASE}learn/`}>Study</a>
          <a href={`${BASE}practice/`}>Practice</a>
          <a href={`${BASE}mock/`}>Mock exam</a>
          <a href={`${BASE}pathways/`}>Pathways</a>
          <a href={`${BASE}forms/`}>Official forms</a>
          <a href={`${BASE}documents/`}>Documents</a>
          <a href={`${BASE}books/`}>Books</a>
          <a href={`${BASE}interview/`}>Interview bank</a>
          <a href={`${BASE}jobs/`}>Jobs</a>
          <a href={`${BASE}scholarships/`}>Scholarships</a>
          <a href={`${BASE}cv/`}>CV check</a>
          <a href={`${BASE}sim/`}>ICU simulator</a>
          <a href={`${BASE}drugs/`}>ICU drug library</a>
          <a href={`${BASE}credits/`}>Credits</a>
        </nav>
        <nav className="foot-links" aria-label="Site">
          <a href={`${BASE}about/`}>About</a>
          <a href={`${BASE}privacy`}>Privacy</a>
          <a href={`${BASE}credits/`}>Credits</a>
        </nav>
      </div>
    </footer>
  );
}
