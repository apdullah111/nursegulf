/**
 * Build-time renderer for the pages that must exist as HTML, not only as JavaScript.
 *
 * The app is client-rendered, so without this a crawler sees an empty shell and every route shares
 * one title. This renders the same components the app uses, so the static HTML cannot drift from
 * the app's markup.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { PathwayPage, PathwaysHub, PATHWAY_PAGES } from './pathways';
import { Home } from './App';
import { sectionCounts } from './bank';

const noop = () => {};
const BASE = import.meta.env.BASE_URL; // '/nursegulf/', trailing slash

/** The labels a reader sees on the hub cards, in the order the hub lists them. */
const LABELS: Record<string, string> = {
  egypt: 'The Egyptian paperwork',
  snle: 'Saudi SNLE',
  nclex: 'US NCLEX-RN',
  india: 'Sitting the NCLEX in India',
};

/**
 * A static navigation bar for the prerendered HTML.
 *
 * The app's own header is rendered by JavaScript, so a page served with scripts off would be an
 * island: no way onward for a reader, and no internal link for a crawler to follow. These are real
 * anchors to the same destinations the app pushes, written into the file at build time. The app
 * replaces this markup on load, exactly as it replaces the rest of the prerendered body.
 */
function staticNav(current: string) {
  const link = (href: string, label: string, id: string) => (
    <a key={id} href={href} aria-current={id === current ? 'page' : undefined}>{label}</a>
  );
  return renderToStaticMarkup(
    <nav className="pw-snav" aria-label="Pathways">
      <a className="pw-snav-brand" href={BASE}>NurseGulf</a>
      <span className="pw-snav-links">
        {link(`${BASE}pathways/`, 'Pathways', 'pathways')}
        {PATHWAY_PAGES.map((p) => link(`${BASE}pathway/${p.id}/`, LABELS[p.id] || p.id, p.id))}
      </span>
    </nav>
  );
}

/** The landing, rendered from the same component the app renders, with the bank summary the page
    carries inline. Counts come from the manifest so the static page and the app agree. */
function home(summary: any) {
  const bank: any = { items: [], cases: [], loaded: [], errors: [], counts: summary?.counts, topics: summary?.topics, types: summary?.types, totals: summary?.totals, summary: summary?.summary };
  const track = 'gulf';
  return renderToStaticMarkup(
    <Home bank={bank} track={track} setTrack={noop} go={noop} counts={sectionCounts(bank, track)} store={{}} />
  );
}

/** Route id (the last path segment) to rendered markup. */
export function renderRoute(id: string, summary?: any): string | null {
  if (id === 'home') return home(summary);
  if (id === 'pathways') return staticNav('pathways') + renderToStaticMarkup(<PathwaysHub go={noop} />);
  const page = PATHWAY_PAGES.find((p) => p.id === id);
  if (!page) return null;
  return staticNav(id) + renderToStaticMarkup(<PathwayPage page={page} go={noop} />);
}

/** Every route that gets its own HTML file, as a path relative to the site root. */
export const PRERENDER_ROUTES: { id: string; path: string }[] = [
  { id: 'home', path: '' },
  { id: 'pathways', path: 'pathways' },
  ...PATHWAY_PAGES.map((p) => ({ id: p.id, path: `pathway/${p.id}` })),
];
