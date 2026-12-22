import { DESTINATIONS } from './cv/requirements';
import { ITEMS, CATEGORIES } from './sim/inventory';
import { SCENARIOS } from './sim/scenario';
import { ENTRIES as CREDIT_ENTRIES } from './Credits';
/**
 * Build-time renderer for the pages that must exist as HTML, not only as JavaScript.
 *
 * The app is client-rendered, so without this a crawler sees an empty shell and every route shares
 * one title. This renders the same components the app uses, so the static HTML cannot drift from
 * the app's markup.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { PathwayPage, PathwaysHub, PATHWAY_PAGES } from './pathways';
import { Plan } from './Plan';
import { Home } from './App';
import { Documents } from './Documents';
import { Ready } from './Ready';
import { Interview } from './Interview';
import { heroMode } from './interview';
import { COLLECTION_SPECS } from './collections.mjs';
/* The bank is data, not code: the build reads the same file the app fetches, so the served HTML for
   /interview/ carries every hospital and every question without a second copy existing. */
import INTERVIEW_BANK from '../public/interview/bank.json';
import { SiteFooter } from './SiteFooter';
import { Courses } from './Courses';
import { Diplomas } from './Diplomas';
import { setInlineFeed } from './courses';
import { Books } from './Books';
import { normalizeItem, sectionCounts } from './bank';
import { Explanations } from './ItemView';
import { SECTIONS, sectionMeta } from './taxonomy';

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
        {/* The official forms mirror is the thing a candidate needs next after a pathway page, so it
            sits with its siblings in this row rather than only in the footer. */}
        {link(`${BASE}forms/`, 'Official forms', 'forms')}
        {/* THE SECTIONS, AND ONE OF THEM IS THE WHOLE POINT. /drugs/ is 139 pages whose only inbound
            link on this site was an anchor inside a panel that JavaScript renders, so a crawler saw
            nothing. These are the same destinations the app's More panel offers, written into the
            file at build time: a reader with scripts off gets onward links, and a crawler gets the
            library in one hop from every prerendered page. */}
        {/* THE THREE SECTIONS THE SITE IS FOR, and until now none of them was in this list. A student
            reached Practice through the drug library's header - one hop through 139 pages of
            pharmacology - because the home page and this footer nav named everything except the
            screens the bank exists for. That is a reader's problem before it is a crawler's. */}
        {link(`${BASE}learn/`, 'Study', 'learn')}
        {link(`${BASE}practice/`, 'Practice', 'practice')}
        {link(`${BASE}mock/`, 'Mock exam', 'mock')}
        {link(`${BASE}documents/`, 'Documents', 'documents')}
        {link(`${BASE}books/`, 'Books', 'books')}
        {link(`${BASE}interview/`, 'Interview bank', 'interview')}
        {link(`${BASE}jobs/`, 'Jobs', 'jobs')}
        {link(`${BASE}scholarships/`, 'Scholarships', 'scholarships')}
        {link(`${BASE}cv/`, 'CV check', 'cv')}
        {link(`${BASE}sim/`, 'ICU simulator', 'sim')}
        {link(`${BASE}drugs/`, 'ICU drug library', 'drugs')}
        {link(`${BASE}credits/`, 'Credits', 'credits')}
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

/**
 * The feed pages. Their data lives in public/<id>/index.json and is fetched by the app at runtime, so
 * the static HTML carries the heading and the document title, and the app fills the list on load.
 * Before this existed, /jobs/ and its three siblings had no index.html at all, so the directory
 * served the feed itself as the default document and a direct link showed raw JSON.
 */
const FEED_PAGES: Record<string, string> = {
  jobs: 'Jobs',
  scholarships: 'Scholarships',
  courses: 'Courses',
  events: 'Events',
};

/* The footer every page carries, rendered once at build time: a page served with scripts off still
   reaches the privacy note and the credits page. The app renders the same component on load. */
const FOOT = renderToStaticMarkup(<SiteFooter />);

/**
 * A build-time block for an app route whose content comes from a list bundled into the app rather
 * than from a feed. /books/ is the first: rendering the component here puts the heading and every
 * title in the served HTML, so a crawler reads the library instead of an empty #root, and the smoke
 * check has an h1 to find. React replaces the block on mount, so nobody reads it twice.
 */
/** The explanation block for one bank item, rendered exactly as the app renders it.
 *
 * This exists for one check. scripts/source-line-test.mjs counts the source lines in this output and
 * compares them with the source blocks the item's data declares, so the guard measures the page
 * rather than the rule that was supposed to produce it. That distinction is the whole point: the
 * rule passed for a week while nothing rendered, because the loader dropped the field between the
 * data and the component. */
export function renderExplanations(rawItem: any): string {
  return renderToStaticMarkup(<Explanations item={normalizeItem(rawItem, 0)} />);
}

export function appRouteBlock(id: string): string | null {
  if (id === 'books') return staticNav('books') + renderToStaticMarkup(<Books />);
  /* The catalogue's three tabs render here for the same reason books does: their rows live in a
     feed, and a page whose HTML is a heading and nothing else is invisible to a crawler. The feed
     is seeded by setCatalogueFeeds below, so this render has the rows the client will have. */
  if (id === 'courses') return staticNav('courses') + renderToStaticMarkup(<Courses part="courses" onPart={() => {}} />);
  if (id === 'events') return staticNav('events') + renderToStaticMarkup(<Courses part="events" onPart={() => {}} />);
  /* /diplomas/ carries its own copy in the served HTML: the page is one honest paragraph, and a
     crawler that cannot run JavaScript is exactly who it is written for. */
  /* THE SERVED DOCUMENT KEEPS ITS LANDMARK. <Diplomas /> is a div, not a main, because the app
     shell already wraps every route body in <main className="wrap"> - a main inside a main was
     the axe finding on this page. The static document has no app shell, so without this wrapper
     it would ship with no main landmark at all and every word on it would fall outside a region.
     Static and hydrated now have the same shape: one main, and the page's own div inside it. */
  if (id === 'diplomas') return staticNav('diplomas') + '<main className="wrap">' + renderToStaticMarkup(<Diplomas />) + '</main>';
  return null;
}

/** Called by scripts/prerender.mjs before any page is rendered: the same feed the page will carry,
 *  or a marker that the feed is not published, so the served HTML and the client agree. */
export function setCatalogueFeeds(feeds: Record<string, any>) {
  for (const [path, raw] of Object.entries(feeds || {})) setInlineFeed(path, raw);
}

/** Route id (the last path segment) to rendered markup, with the footer every page carries. */
export function renderRoute(id: string, summary?: any): string | null {
  const body = routeBody(id, summary);
  return body === null ? null : body + FOOT;
}

function routeBody(id: string, summary?: any): string | null {
  /* The landing page carried NO static nav, which is why a crawler could follow 21 hrefs from the front
     page and reach 15 pages. The sections now live in the FOOTER (src/SiteFooter.tsx), which every
     prerendered page carries: a footer nav is an ordinary, visible pattern, a crawler does not care
     where the links are, and the top of the page never changes shape between the static markup and
     the app - which the top-of-page version did, by 40px on a 390px screen. */
  if (id === 'home') return home(summary);
  /* The catalogue's three tabs render from feeds. Their rows are seeded by setCatalogueFeeds, so
     this is the same component with the same data the client gets on its first render. */
  if (id === 'courses' || id === 'events') {
    return staticNav(id) + renderToStaticMarkup(<Courses part={id as any} onPart={noop} />);
  }
  /* THE SERVED DOCUMENT KEEPS ITS LANDMARK. <Diplomas /> is a div, not a main, because the app
     shell already wraps every route body in <main className="wrap"> - a main inside a main was
     the axe finding on this page. The static document has no app shell, so without this wrapper
     it would ship with no main landmark at all and every word on it would fall outside a region.
     Static and hydrated now have the same shape: one main, and the page's own div inside it. */
  if (id === 'diplomas') return staticNav('diplomas') + '<main className="wrap">' + renderToStaticMarkup(<Diplomas />) + '</main>';
  if (FEED_PAGES[id]) {
    return staticNav(id) + renderToStaticMarkup(
      <main className="wrap">
        <section className="sec">
          <div className="sec-head"><h1>{FEED_PAGES[id]}</h1></div>
        </section>
      </main>,
    );
  }
  if (id === 'pathways') return staticNav('pathways') + renderToStaticMarkup(<PathwaysHub go={noop} />);
  /* Every row is in the served HTML: the build's snapshot is the initial state of the same
     component the app renders, so the static page cannot drift from the live one. */
  if (id === 'documents') return staticNav('documents') + renderToStaticMarkup(<Documents />);
  /* The report with no sitting: it renders the explanation of what it does, which is what a
     crawler and a first-time visitor should see. A verdict needs a result held in memory. */
  if (id === 'ready') return staticNav('ready') + renderToStaticMarkup(<Ready bank={null} result={null} go={noop} standalone />);
  /* The builder with no answers: the three questions and the paragraph that says what a plan is
     composed from. A plan needs answers, and answers live in the query string, so the served page
     is the questions - which is exactly what a reader arriving cold should get. */
  if (id === 'plan') return staticNav('plan') + renderToStaticMarkup(<Plan onGo={noop} />);
  if (id === 'interview') return staticNav('interview') + renderToStaticMarkup(<Interview initial={INTERVIEW_BANK as any} go={noop} />);
  if (id.startsWith('interview/')) {
    const one = (INTERVIEW_BANK as any).collections.find((c: any) => c.id === id.slice('interview/'.length));
    if (!one) return null;
    return staticNav('interview') + renderToStaticMarkup(
      <Interview initial={INTERVIEW_BANK as any} id={one.id} go={noop} />,
    );
  }
  const page = PATHWAY_PAGES.find((p) => p.id === id);
  if (!page) return null;
  return staticNav(id) + renderToStaticMarkup(<PathwayPage page={page} go={noop} />);
}

/**
 * Every route the app can be on, as a directory that gets its own index.html.
 *
 * A client-rendered route works when it is clicked into, because the app pushes the path itself. It
 * does not work when it is reloaded, bookmarked, shared or added to a phone's home screen: GitHub
 * Pages has no file at that path, so the visitor gets a 404. These pages carry the app shell; the
 * client boots and renders the right screen from the path, exactly as it does on a click-through.
 */
export { appPathMeta } from './meta';

/**
 * Everything the section blocks need, from the two sources the app itself reads: taxonomy for the
 * blueprint facts (name, weight, published range, what the section covers) and the bank manifest for
 * the item counts. Nothing here is written by hand, so a block cannot drift from the page it sits on.
 *
 * `weight` and `range` are null when the taxonomy has none for a section, which is the signal the
 * block writer uses to drop the weight clause rather than soften it into a vague claim.
 */
export type SectionFact = {
  id: string;
  track: string;
  name: string;
  blurb: string;
  weight: number | null;
  range: [number, number] | null;
  items: number;
  /** the bank's own section ids that resolve to this route id, so a block can read the bank rows */
  bankSections: string[];
};

/**
 * The same idea for the three pages that render real content but ship a shell: /cv/, /sim/ and
 * /credits/. Each fact below is read from the module that page renders from, so the block cannot
 * state a number the page does not use. /diplomas/ is deliberately absent: its feed has never been
 * published, so there is no sourced fact to state beyond "there are none", and a page whose only
 * sentence is that is not worth listing in a sitemap.
 */
export function pageFacts(jobs?: any): Record<string, any> {
  const countries = Array.isArray(jobs?.countries) ? jobs.countries : [];
  const postings = countries.reduce((n: number, c: any) => n + (Number(c?.count) || 0), 0);
  /* Countries that carry postings, not countries the file happens to list: the sentence reads
     "5,741 postings across 19 countries" otherwise, and two of those nineteen hold nothing. */
  const withPostings = countries.filter((c: any) => (Number(c?.count) || 0) > 0).length;
  return {
    cv: { destinations: DESTINATIONS.length, postings, countries: withPostings },
    sim: { items: ITEMS.length, categories: CATEGORIES.length, scenarios: SCENARIOS.length },
    credits: {
      entries: CREDIT_ENTRIES.map((e: any) => ({ what: e.what, who: e.who, licence: e.licence })),
    },
  };
}

export function sectionFacts(summary?: any): SectionFact[] {
  const bank: any = { items: [], cases: [], loaded: [], errors: [], counts: summary?.counts, topics: summary?.topics, types: summary?.types, totals: summary?.totals, summary: summary?.summary };
  const byTrack: Record<string, Map<string, number>> = {
    gulf: sectionCounts(bank, 'gulf'),
    nclex: sectionCounts(bank, 'nclex'),
  };
  return SECTIONS.map((s) => ({
    id: s.id,
    track: s.track,
    name: s.name,
    blurb: s.blurb,
    weight: typeof s.weight === 'number' ? s.weight : null,
    range: Array.isArray(s.range) ? ([s.range[0], s.range[1]] as [number, number]) : null,
    items: byTrack[s.track]?.get(s.id) ?? 0,
    bankSections: Object.keys((summary && summary.counts && summary.counts[s.track]) || {})
      .filter((k) => sectionMeta(s.track as any, k).id === s.id),
  }));
}

export const APP_PATHS: string[] = [
  'practice',
  /* /practice/all/ is the address the app used to push for "all sections" and the one a bookmark
     may still hold. It is the same screen as /practice/ and canonicalises to it, but it has to answer
     with a page of its own: a path that exists only as a client-side route gets the host's 404 on a
     direct GET, which is what a shared link and a crawler see. */
  'practice/all',
  /* /results/ is the one route a candidate lands on by finishing an exam, and until now it was the
     one route with no page: the host's 404 document happens to mount the router and render it, so it
     worked by accident of the shell. That is a route that answers 404 at the edge for a page a
     candidate may paste to a friend, and it stops working the day the shell changes. It gets a page
     like the others, unlisted and noindex: it renders one visitor's own attempt. */
  'results',
  'mock', 'learn', 'study', 'mistakes', 'progress', 'exam', 'diplomas', 'cases', 'cv', 'credits', 'sim', 'books',
  ...SECTIONS.map((s) => `practice/${s.id}`),
  ...SECTIONS.map((s) => `learn/${s.id}`),
  /* One page per focused collection, because the app LINKS to them: the Study cards push
     /practice/c:<id>/, so a link the site itself emits was answering the host's 404 on a direct GET.
     An item URL is different - nothing links to /practice/item/<id>/ and there are 3,362 of them, so
     that one gets a redirect on the host that has redirects and nothing more. */
  ...COLLECTION_SPECS.map((c: any) => `practice/collection/${c.id}`),
];

/** Every route that gets its own HTML file, as a path relative to the site root. */
export const PRERENDER_ROUTES: { id: string; path: string }[] = [
  { id: 'home', path: '' },
  { id: 'pathways', path: 'pathways' },
  { id: 'documents', path: 'documents' },
  { id: 'interview', path: 'interview' },
  /* One page per collection, not one per hospital: someone searching "Magdi Yacoub interview
     questions" should land on that hospital, not on a hub they have to click through, and the same
     is true of the questions that are not about any one hospital. The hub renders every collection
     in the bank, so this list has to be every collection too - the filter here used to be
     kind === 'hospital', which left 'general' with 24 items, a tile on /interview/, and a 404
     behind it. A page that exists but is not in this list is a link that dies on reload. */
  /* A hospital is published when its hero exists: its own cover photograph, or its own mark on a
     plate when it has no cover. A record with neither gets no page, and routes.mjs applies the same
     rule to the sitemap. heroMode() in src/interview.ts is the one place that decides. */
  ...(INTERVIEW_BANK as any).collections
    /* A retired record gets no page: see the same rule in scripts/routes.mjs, which keeps it out of
       the sitemap. Both have to agree or the page and the sitemap disagree about the site. */
    .filter((c: any) => !c.retired && (c.kind !== 'hospital' || heroMode(c) !== 'none'))
    .map((c: any) => ({ id: `interview/${c.id}`, path: `interview/${c.id}` })),
  ...Object.keys(FEED_PAGES).map((id) => ({ id, path: id })),
  ...PATHWAY_PAGES.map((p) => ({ id: p.id, path: `pathway/${p.id}` })),
  { id: 'plan', path: 'plan' },
  { id: 'ready', path: 'ready' },
];
