/**
 * Writes one HTML file per prerendered route into dist, plus dist/404.html.
 *
 * Runs after the client build, which produced dist/index.html and the hashed assets. Nothing here
 * is interactive: no prompt, no environment assumption beyond the repo itself, so an unattended
 * nightly job can run it.
 */
import fs from 'fs';
import path from 'path';
import { ROUTES, APP_ROUTES_WITH_CONTENT, EXCLUDED_FROM_SITEMAP, sitemapPaths } from './routes.mjs';
import { checkCoverage } from './coverage.mjs';
import { SITE_URL, ORG_ID, WEBSITE_ID, PERSON_ID } from './site.mjs';
import { SITE_GRAPH, graphJson } from './site-graph.mjs';
import { hostBase } from './host-base.mjs';

/* The founder line and the address, read from the one file the app reads too. They were typed into
   three writers and had drifted, so the prerender said "Founder & CEO" while the app said
   "Founder". */
const SITE_FACTS = JSON.parse(fs.readFileSync('src/site-facts.json', 'utf8'));
const escHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
import { appBlock, BLOCK_ROUTES } from './app-blocks.mjs';
import { sectionBlock, writeLearnFacts } from './section-blocks.mjs';
import { pageBlock } from './page-blocks.mjs';
import { inlineSummaryTag } from './bank-inline.mjs';
import { rootOwnText, MIN_CONTENT_TEXT } from './page-text.mjs';
import { notFoundDocument } from './not-found.mjs';
import { build as buildDrugLibrary, buildIndex as buildDrugIndex } from './drug-shell.mjs';
import { injectCoursesTag } from './courses-inline.mjs';
import { SIM_BOOT_CSS, SIM_BOOT_BODY } from './sim-boot.mjs';
import { citedDocuments, documentsSectionHtml } from './credits-sources.mjs';
import { practiceSourcesHtml } from '../src/credits-practice.mjs';
import { computeLedger, cardCredits, cardCreditsHtml } from './credits-ledger.mjs';

/* The credits page explains itself in a paragraph that used to exist only after hydration. A
   sentence that says why the site does what it does is the reason the page is worth indexing, so
   it is read from the same file the page renders and written into the served HTML. */
const CREDITS_NOTE = JSON.parse(fs.readFileSync('src/credits-note.json', 'utf8'));
/* The credits hero, read from the same file src/Credits.tsx imports, so the served words and the
   rendered words cannot drift: there is one copy of them. Measured 1 January: /credits/ painted its
   largest element (P.ui-lede, 31,230 px2) at 5,328-5,652 ms on a throttled phone because the hero
   was the one thing on the page not in the document, so the largest paint waited behind a 620 KB
   parse, a hydration pass and the route chunk. */
const CREDITS_HERO = JSON.parse(fs.readFileSync('src/credits-hero.json', 'utf8'));
/* The practice question sources. An attribution that exists only after JavaScript is not one a
   crawler or a reader without it ever gets, and these cards credit work under the licence it
   comes with. The records are the same file the practice items are joined against. */
const PRACTICE_CREDITS = JSON.parse(fs.readFileSync('src/credits-practice.json', 'utf8'));

/* The graph is built inside the SSR loop; the app shells are written after it and carry the same
   nodes, so the last one built is kept here rather than duplicated. */
let SITE_GRAPH_OUT = null;

/* The build-time path base, resolved exactly as vite.config.ts resolves it. One definition, because a
   base typed into two files is a base that goes wrong in one of them, and the prerenderer is where a
   wrong base multiplies across every route rather than showing up on one page. The public address is
   a different thing and lives in scripts/site.mjs. */
const BASE = hostBase();
const DIST = 'dist';

/* prerender is not idempotent: a second run on the same dist takes the previous run's landing page
   as its shell and grows every app page by about 18 KB. It must run once on a fresh vite build,
   which build:site does, so a second run is a mistake worth stopping for rather than inflating. */
if (fs.existsSync(path.join(DIST, 'sim', 'index.html'))) {
  throw new Error(
    'prerender: dist/sim/index.html already exists. prerender runs once on a fresh vite build; a ' +
      'second run would use the previous run as its shell and grow every app page by ~18 KB.'
  );
}

/* The drug fragments are source, not pages. vite copies public/ wholesale, so they land in dist and
   the sitemap coverage check below would read them as served pages with no sitemap entry. They are
   removed here, before any check runs; the documents that replace them are assembled at the end. */
fs.rmSync(path.join(DIST, 'drugs', 'fragments'), { recursive: true, force: true });
/* The bank's counts travel inside the page: the landing then paints on the first frame instead of
   waiting for a fetch. Only the keys something reads travel with them - scripts/bank-inline.mjs
   says which and why. The whole manifest was 78,817 bytes on every page, 57,424 of them a topic
   list no component reads before a session starts. */
const summaryPath = path.join(DIST, 'bank', 'index.json');
const summaryTag = fs.existsSync(summaryPath)
  ? inlineSummaryTag(JSON.parse(fs.readFileSync(summaryPath, 'utf8')))
  : '';
const shell = fs
  .readFileSync(path.join(DIST, 'index.html'), 'utf8')
  .replace('</body>', `${summaryTag}</body>`);

const mod = await import('../dist-ssr/prerender.mjs');

/* The catalogue's three tabs render from feeds. Hand the server the same data the page will carry,
   or a marker that the feed is not published, before any page is rendered - otherwise the served
   HTML and the client's first render disagree, which is a hydration mismatch. */
{
  const feeds = {};
  for (const rel of ['courses/index.json', 'events/index.json', 'diplomas/index.json']) {
    const full = path.join(DIST, rel);
    feeds[rel] = fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : { __missing: true };
  }
  mod.setCatalogueFeeds(feeds);
}
const summary = fs.existsSync(path.join(DIST, 'bank', 'index.json'))
  ? JSON.parse(fs.readFileSync(path.join(DIST, 'bank', 'index.json'), 'utf8'))
  : null;
const { renderRoute, PRERENDER_ROUTES, APP_PATHS, appPathMeta, sectionFacts, pageFacts, appRouteBlock } = mod;

/* Read once: taxonomy for what each section is and how the blueprint weights it, the manifest for
   how many items test it. Nothing in a section block is typed by hand. */
const SECTION_FACTS = sectionFacts(summary);

/* The job feed, for the CV page's block: how many postings the checker actually reads. Read from
   the source file rather than the build copy, so the number is the same on every run. */
const JOBS = (() => {
  for (const p of [path.join(DIST, 'jobs', 'index.json'), path.join('public', 'jobs', 'index.json')]) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { /* next */ }
  }
  return null;
})();
const PAGE_FACTS = pageFacts(JOBS);

/* scripts/routes.mjs is what the sitemap is built from, and it has to be the same list as this
   prerender's. If they drift apart the build stops here, because the alternative is a sitemap that
   lists a page whose HTML is the app shell, or a prerendered page no sitemap mentions. */
const manifest = ROUTES.map((r) => ({ id: r.id, path: r.path }));
const actual = PRERENDER_ROUTES.map((r) => ({ id: r.id, path: r.path }));
if (JSON.stringify(manifest) !== JSON.stringify(actual)) {
  throw new Error(
    'prerender: scripts/routes.mjs and PRERENDER_ROUTES disagree\n' +
      `  routes.mjs: ${JSON.stringify(manifest)}\n` +
      `  prerender:  ${JSON.stringify(actual)}`
  );
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Metadata only: nothing here changes a pixel. The absolute address comes from scripts/site.mjs, so
   a domain move is one edit. No sameAs, address, telephone, email, foundingDate, aggregateRating,
   review, SearchAction, Course or LearningResource, and no price claim: the site cannot fill those
   truthfully yet, and a rich result built on a guess is worse than none. */
const siteTags = () =>
  [
    '<link rel="icon" href="' + SITE_URL + 'favicon.ico" sizes="any" />',
    '<link rel="icon" type="image/png" sizes="16x16" href="' + SITE_URL + 'favicon-16.png" />',
    '<link rel="icon" type="image/png" sizes="32x32" href="' + SITE_URL + 'favicon-32.png" />',
    '<link rel="icon" type="image/png" sizes="48x48" href="' + SITE_URL + 'favicon-48.png" />',
    '<link rel="apple-touch-icon" sizes="180x180" href="' + SITE_URL + 'apple-touch-icon.png" />',
    /* Root-relative on purpose: each host fetches its own manifest, so the icons resolve against
       the address that host actually serves. SITE_URL would point github.io at pages.dev, which is
       cross-origin and a browser is allowed to refuse it. BASE is the tree's own path base, so this
       is /nursegulf/manifest.webmanifest on github.io and /manifest.webmanifest on pages.dev. */
    '<link rel="manifest" href="' + BASE + 'manifest.webmanifest" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="NurseGulf" />',
    '<meta property="og:image" content="' + SITE_URL + 'og-image-1200x630.jpg" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:image" content="' + SITE_URL + 'og-image-1200x630.jpg" />',
  ].join('\n  ');

const pageTags = (meta, canonical) =>
  [
    siteTags(),
    '<meta property="og:title" content="' + esc(meta.title) + '" />',
    '<meta property="og:description" content="' + esc(meta.desc) + '" />',
    '<meta property="og:url" content="' + canonical + '" />',
    '<meta name="twitter:title" content="' + esc(meta.title) + '" />',
    '<meta name="twitter:description" content="' + esc(meta.desc) + '" />',
  ].join('\n  ');

// the titles live in src/meta.ts, but that module is not part of the SSR bundle's exports here;
// keep the small table in one place by reading it out of the client bundle is worse than a copy,
// so the copy is checked: the prerenderer fails loudly if a route has no entry.
const META = JSON.parse(fs.readFileSync(path.join('scripts', 'route-meta.json'), 'utf8'));

/* A description must not carry a hand-written count. The count changes whenever the data does, and
   the description is the version of the claim most people meet first, in a search result or a link
   preview, so a stale number there is the worst place to keep one. A description that needs a number
   carries {questions}, and the number is computed here from the collection by the same rule the page
   uses: the items plus the questions reported from interviews. A collection with nothing to count
   loses the clause rather than publishing a zero, and {answers} is dropped the same way, so a page
   cannot go on claiming an answer under every question after the answers have gone. */
const INTERVIEW_BANK = JSON.parse(fs.readFileSync(path.join('public', 'interview', 'bank.json'), 'utf8'));
/* The hospital credits, computed by the same function the app renders, so the served HTML and the
   hydrated page cannot say different things. */
const CARD_CREDITS = cardCredits(INTERVIEW_BANK, computeLedger(
  JSON.parse(fs.readFileSync(path.join('public', 'credits', 'assets.json'), 'utf8')), INTERVIEW_BANK, 'public').rows);
const countedQuestions = (c) =>
  (c.items || []).length +
  (c.reported || []).reduce((n, g) => n + (g.questions || []).filter((q) => String(q?.text || '').trim()).length, 0);
/* The answer clause is derived the same way, never written by hand. A page with no answers loses the
   clause entirely rather than promising one under every question, and a page with answers on only
   some of its questions says how many, because "under each question" is a claim the data can falsify. */
const countedAnswers = (c) =>
  (c.reported || []).reduce((n, g) => n + (g.questions || []).filter((q) => String(q?.answer || '').trim()).length, 0);
const answerClause = (answers, questions) => {
  if (!answers) return '';
  if (answers >= questions) return ', with a model answer under each question';
  return `, with a model answer under ${answers} of them`;
};
/* A set written for the interview is not a set a candidate was reported as being asked, so the head
   says preparation and never that the hospital asks it. The only collections whose questions were
   reported are the ones with a reported block; everything else is preparation. */
const preparationDesc = (desc, questions, answers) => {
  const name = (/^What (.+?) asks nurses at interview/.exec(desc) || [])[1] || '';
  return `Preparation questions for nurses interviewing at ${name}: ${questions} questions${answers >= questions ? ', each with a model answer' : ''}.`;
};

const descFor = (id, desc) => {
  if (!desc.includes('{questions}')) return desc;
  const m = /^interview\/(.+)$/.exec(id);
  const c = m ? (INTERVIEW_BANK.collections || []).find((x) => x.id === m[1]) : null;
  const n = c ? countedQuestions(c) : 0;
  if (c && !(c.reported || []).length && (c.items || []).length && n) return preparationDesc(desc, n, (c.items || []).filter((q) => String(q?.answer || q?.why || '').trim()).length);
  if (!n) {
    /* A page whose collection is not in the bank yet, or has nothing to count, still needs a sentence
       that reads. Dropping the tokens can leave a colon with nothing after it, so the colon goes too. */
    return desc
      .replace(/\{answers\}/g, '')
      .replace(/:\s*\{questions\}\s*and\s*/g, ', and ')
      .replace(/:\s*\{questions\}\s*/g, ': ')
      .replace(/\s*\{questions\}\s*/g, ' ')
      .replace(/\s*:\s*(?=[.,])/g, '')
      .replace(/\s*:\s*$/, '')
      .trim();
  }
  return desc
    .replace(/\{questions\}/g, `${n} question${n === 1 ? '' : 's'}`)
    .replace(/\{answers\}/g, answerClause(c ? countedAnswers(c) : 0, n));
};

let written = 0;
/* ---- THE ROUTE CHUNK STARTS LOADING WITH THE HTML, NOT AFTER THE WIPE ----
 *
 * The entry mounts with createRoot, whose first commit discards #root's prerendered children, and every
 * route component is a lazy import. So the prerendered page is painted, taken away, and put back when
 * the route's chunk arrives: page-only LCP on /interview/ measured 5,520 ms on pages.dev and 5,684 on
 * github.io against 1,724-1,760 first contentful paint. Prerendering was buying the first paint and
 * costing the second.
 *
 * The mitigation (src/prerenderedBody.ts) keeps the captured body on screen in the meantime, and it
 * stays: this does not change the mount shape. What it changes is when the chunk starts - a
 * modulepreload in the page's own head starts the fetch while the HTML is still parsing, so the chunk
 * is in flight during the entry's own download instead of after it.
 *
 * The mapping comes from Vite's manifest, not from a guess at hashed names: the manifest is emitted
 * because vite.config.ts sets build.manifest. A route with no entry, or a build without a manifest,
 * simply gets no preload - a page that loads as it did before, never a page that preloads the wrong
 * file. */
const ROUTE_SOURCE = {
  interview: 'src/Interview.tsx', documents: 'src/Documents.tsx', jobs: 'src/Jobs.tsx',
  cv: 'src/Cv.tsx', scholarships: 'src/Scholarships.tsx', books: 'src/Books.tsx',
  courses: 'src/Courses.tsx', events: 'src/Courses.tsx', cases: 'src/Cases.tsx',
  exam: 'src/Exam.tsx', diplomas: 'src/Diplomas.tsx', practice: 'src/Exam.tsx',
};
const viteManifest = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIST, '.vite', 'manifest.json'), 'utf8'));
  } catch {
    return null;
  }
})();
function routePreload(rel) {
  const key = String(rel || '').split('/')[0];
  const src = ROUTE_SOURCE[key];
  if (!viteManifest || !src) return '';
  const seen = new Set();
  const files = [];
  const walk = (id) => {
    const e = viteManifest[id];
    if (!e || seen.has(id)) return;
    seen.add(id);
    if (e.file && e.file.endsWith('.js')) files.push(e.file);
    for (const dep of e.imports || []) walk(dep);
  };
  walk(src);
  if (!files.length) return '';
  return '\n  ' + files.map((f) => `<link rel="modulepreload" crossorigin href="${BASE}${f}">`).join('\n  ');
}

for (const { id, path: rel } of PRERENDER_ROUTES) {
  /* /jobs/ and /scholarships/ are feed pages: their rows arrive at runtime, so without this the
     served HTML is a heading and a lede and nothing a crawler can read. The block describes what the
     page holds and how it is kept current, with no figure in it, because the feed is rebuilt through
     the day and a count copied into the HTML goes stale on a public page. */
  const rendered = renderRoute(id, summary);
  const feedBlock = pageBlock(rel, PAGE_FACTS, { heading: false });
  /* Before the footer, not after it: the footer is the last thing in #root on every page, and a
     paragraph appended after it reads as a stray line under the sign-off. */
  const body = feedBlock && rendered.includes('<footer')
    ? rendered.replace('<footer', feedBlock + '<footer')
    : rendered + feedBlock;
  if (!body) throw new Error(`prerender: no markup for route ${id}`);
  const meta = META[id];
  if (!meta) throw new Error(`prerender: no title for route ${id} in scripts/route-meta.json`);
  meta.desc = descFor(id, meta.desc);

  const canonical = rel ? `${SITE_URL}${rel}/` : SITE_URL;
  let html = shell
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(meta.desc)}" />`);

  if (!html.includes('rel="canonical"')) {
    html = html.replace('</head>', `  <link rel="canonical" href="${canonical}" />\n</head>`);
  }

  /* THE PRERENDERED PAGES NEED THIS MOST, and they are not the shell pages: /interview/ is the route
     the measurement found at 5.5 s, and it is rendered here rather than from shellWithTags. Its route
     chunk is the one the wipe waits for, so the preload goes in beside the canonical. */
  const preloadTags = routePreload(rel);
  if (preloadTags) html = html.replace('</head>', preloadTags + '\n</head>');

  /* One graph for the whole site, built once so every page carries the same @id for the Person,
     Organization and WebSite rather than only the landing page carrying them at all. The ids come
     from SITE_URL, so the domain move changes them in one place. Claims kept to what the site can
     support: jobTitle is Founder, the sameAs list holds only profiles that exist and carry the name,
     and there is no address, founding date, staff count, rating or price. The Arabic name is his own
     spelling of his own name, given on 8 December 2026 alongside his bio line; it is not a
     transliteration this site invented, and it should not be "corrected" to a different spelling. */

  /* Structured data, written at build time so it exists without JavaScript. Only the two types
     whose required fields this site can actually fill: a WebSite and Organization for the landing,
     a BreadcrumbList for the pathway pages. Article/TechArticle is deliberately absent: Google
     requires an image and an author for that rich result and this site has neither, and shipping a
     type whose required fields are missing would be worse than shipping none. */
  SITE_GRAPH_OUT = SITE_GRAPH;
  /* A trail has to match the site's own navigation, so a page that is not under Pathways does not
     claim to be. Documents is a top-level destination. */
  const trail = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
    ...(rel === 'documents'
      ? []
      : [{ '@type': 'ListItem', position: 2, name: 'Pathways', item: `${SITE_URL}pathways/` }]),
    { '@type': 'ListItem', position: rel === 'documents' ? 2 : 3, name: meta.title.replace(/ · NurseGulf$/, ''), item: canonical },
  ];
  const graph = rel === ''
    ? SITE_GRAPH
    : [...SITE_GRAPH, { '@type': 'BreadcrumbList', itemListElement: trail }];
  html = html.replace('</head>', '  ' + pageTags(meta, canonical) + '\n</head>');
  const jsonld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  html = html.replace('</head>', `  <script type="application/ld+json">${jsonld}</script>\n</head>`);

  const dir = path.join(DIST, rel || '.');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  written++;
}

/* The routes the app renders on the client get the shell as their own index.html. Without these a
   reload, a bookmark, a shared link or a home-screen icon is a 404: the page works when you click
   into it and fails the moment you come back to it.
 *
 * Each one carries its own title, description, canonical and (where it is a state screen nobody
 * should find in a search result) a noindex. They used to inherit the landing page's title, which
 * made 36 pages compete with the home page for one title and left none of them able to rank.
 * A route with no entry in src/meta.ts stops the build here: the alternative is a new route
 * quietly shipping as another page's title again. */
const shellWithTags = shell.replace('</head>', '  ' + siteTags() + '\n</head>');



/* ---- /sim paints the bay from the document ----
 *
 * /sim is the one route whose first second is spent waiting: the entry chunk is 207 KB and nothing of
 * ours runs until it lands. So that page's HTML carries the bay itself (scripts/sim-boot.mjs): the
 * field, the trace and the line with their CSS inline in the head ahead of the app's stylesheet,
 * and the markup as the first thing in the body. The app's own loading screen replaces it inside a
 * single task when the bundle parses, at the same trace position, so no frame is painted with both.
 *
 * The stylesheet stops being render-blocking on this page alone, with a noscript copy so a visitor
 * without JavaScript still gets a styled page. Both substitutions are asserted: if the shell ever
 * stops carrying the stylesheet link or the empty root, the build fails here rather than shipping a
 * page whose first frame is the landing copy again.
 */
function withSimBoot(html) {
  const link = html.match(/<link rel="stylesheet" crossorigin href="([^"]+)">/);
  if (!link) throw new Error('prerender: the shell has no stylesheet link, so /sim cannot paint from its HTML');
  const css = link[1];
  const styled =
    SIM_BOOT_CSS +
    '\n  <link rel="stylesheet" crossorigin href="' + css + '" media="print" onload="this.media=\'all\'" />' +
    '\n  <noscript><link rel="stylesheet" crossorigin href="' + css + '" /></noscript>';
  if (!html.includes('<body>')) throw new Error('prerender: the shell has no <body>, so /sim cannot paint from its HTML');
  return html.replace(link[0], styled).replace('<body>', '<body>\n' + SIM_BOOT_BODY);
}
const shellSim = withSimBoot(shellWithTags);

let appPages = 0;
for (const rel of APP_PATHS || []) {
  const meta = appPathMeta(rel);
  if (!meta || !meta.title || !meta.desc) {
    throw new Error(
      'prerender: app route "' + rel + '" has no title and description in src/meta.ts (APP).\n' +
        '  Add an entry, or take the path out of APP_PATHS in src/prerender.tsx. A page with no ' +
        'title of its own is the defect this table exists to prevent.'
    );
  }
  const canonical = SITE_URL + (meta.canonical ? meta.canonical + '/' : rel + '/');
  const head = [
    '  <link rel="canonical" href="' + canonical + '" />',
    ...(meta.noindex ? ['  <meta name="robots" content="noindex" />'] : []),
    '  <meta property="og:title" content="' + esc(meta.title) + '" />',
    '  <meta property="og:description" content="' + esc(meta.desc) + '" />',
    '  <meta property="og:url" content="' + canonical + '" />',
  ].join('\n');
  const base = (rel === 'sim' ? shellSim : shellWithTags).replace('</head>', routePreload(rel) + '\n</head>');
  const html = base
    .replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(meta.title) + '</title>')
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, '<meta name="description" content="' + esc(meta.desc) + '" />')
    .replace('</head>', head + '\n</head>');
  /* The 3D anatomy models are CC BY, and an attribution that exists only inside the JS is not an
     attribution a crawler can read. /credits/ is a client-rendered shell, so the licence line goes
     into the served HTML as well. It sits inside #root, so React replaces it on mount and a reader
     never sees it twice. */
  const license = rel === 'credits'
    ? '<div class="wrap">'
      + '<div class="ui-head"><p class="ui-kicker">' + esc(CREDITS_HERO.kicker) + '</p>'
      + '<h1 class="ui-title">' + esc(CREDITS_HERO.title) + '</h1>'
      + '<p class="ui-lede">' + esc(CREDITS_HERO.lede) + '</p></div>'
      + '<p>3D anatomy models: Bodyparts3D, \u00a9 The Database Center for Life Science licensed under CC Attribution 4.0 International. Source: <a href="https://lifesciencedb.jp/bp3d/">Bodyparts3D</a>.</p>' + '<p>' + esc(CREDITS_NOTE.thinCard) + '</p>'
      + cardCreditsHtml(CARD_CREDITS) + practiceSourcesHtml(PRACTICE_CREDITS) + documentsSectionHtml(citedDocuments(INTERVIEW_BANK), CREDITS_NOTE.hostNotes) + '</div>'
    : '';
  /* App routes get their block from scripts/app-blocks.mjs. It sits inside #root, so React replaces
     it on mount and nobody reads it twice. */
  /* The founder line is part of the shell, not only of React: a page whose only mention of the
     person is inside a script is a page where a crawler reads a Person node asserting a founder and
     sees nobody. So it goes into #root on every app route as well, and React replaces it on mount. */
  /* The app shells carry the same graph as the SSR pages, so a crawler reading /practice/ alone
     still finds the Organization, Person and WebSite with the same @id. */
  const appGraph = SITE_GRAPH_OUT ? graphJson() : '';
  const htmlWithGraph = appGraph
    ? html.replace('</head>', '  <script type="application/ld+json">' + appGraph + '</script>\n</head>')
    : html;
  /* The inquiry line sits in the generated footer too, so a reader on any page the prerender writes - credits among them - has the address in front of them, in the same shape the app footer uses: the address as the link's own visible text, mailto to the same. */
  const FOUNDER = `<footer class="foot"><div class="foot-in"><p class="foot-founder">${escHtml(SITE_FACTS.founder)}</p><p class="foot-line">Questions about the site go to <a href="mailto:${SITE_FACTS.email}">${SITE_FACTS.email}</a>.</p></div></footer>`;
  /* The licence line is a condition of the CC BY anatomy models, so it is never dropped and it never
     stands in for the page's block: it goes in front of it. It used to be the whole answer for
     /credits/, which meant scripts/page-blocks.mjs wrote that page's block and the build threw it
     away - the page served the licence sentence alone, 149 characters of it, exactly at the guard's
     floor. A block nobody can see is not a block. */
  const pageB = pageBlock(rel, PAGE_FACTS, { heading: !license });
  const block = license ? license + pageB : (appRouteBlock && appRouteBlock(rel)) || appBlock(rel) || sectionBlock(rel, SECTION_FACTS) || pageB;
  /* ONE MAIN IN THE SERVED DOCUMENT, the same rule renderRoute applies to the pages it writes. The
     app shell supplies the main after hydration (main.tsx calls createRoot, whose first commit
     replaces this markup rather than nesting inside it), so a document without one here is a document
     whose every word falls outside a landmark for a crawler and for a reader with scripts off. A block
     that already carries a main is left alone rather than wrapped twice. */
  const injected = block
    ? (/<main[\s>]/.test(block) ? block : '<main class="wrap">' + block + '</main>') + FOUNDER
    : FOUNDER;
  const out = htmlWithGraph.replace('<div id="root"></div>', '<div id="root">' + injected + '</div>');
  const dir = path.join(DIST, rel);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), out);
  appPages++;
}

// GitHub Pages serves 404.html for a path with no file. It has to be the app shell, or a deep
// link that arrives before the prerendered files exist would show Pages' own 404.
/* The 404 document was a copy of the shell, so it carried the landing page's title: a person who
   mistyped a URL got a tab that said the site's name, and a crawler got two pages claiming one
   title. It gets its own, and noindex, so a soft 404 can never be indexed. Everything else about it
   is unchanged: it is still the app shell, because a deep link that arrives before its page exists
   has to boot the app rather than show the host's own error. */
/* The catalogue page carries its feed in the page: without it the served HTML is a heading and
   nothing else, which is invisible to a crawler and empty on the first frame. */
const coursesPage = path.join(DIST, 'courses', 'index.html');
if (fs.existsSync(coursesPage)) {
  const inlined = injectCoursesTag(coursesPage);
  if (inlined.rows) console.log(`courses-inline: ${inlined.rows} rows, ${inlined.bytes} bytes in ${inlined.path}`);
}
const eventsPage = path.join(DIST, 'events', 'index.html');
const eventsFeed = path.join(DIST, 'events', 'index.json');
if (fs.existsSync(eventsPage)) {
  const e = fs.existsSync(eventsFeed)
    ? injectCoursesTag(eventsPage, { feedPath: eventsFeed, rel: 'events/index.json', key: 'events' })
    : injectCoursesTag(eventsPage, { missing: 'events/index.json' });
  console.log(`events-inline: ${e.rows || 0} rows, ${e.bytes || 0} bytes in the events page`);
}
for (const rel of ['diplomas/index.json']) {
  const page = path.join(DIST, rel.split('/')[0], 'index.html');
  if (fs.existsSync(page) && !fs.existsSync(path.join(DIST, rel))) {
    const m = injectCoursesTag(page, { missing: rel });
    if (m.bytes === 0) console.log(`courses-inline: ${rel} is not published, the page says so`);
  }
}

fs.writeFileSync(path.join(DIST, '404.html'), notFoundDocument(shellWithTags));

/* The hyphenated spelling of a section route, as an alias page.
 *
 * The section chip on every study screen reads "Maternal-child", and the route id is maternal_child,
 * so a reader who types what the chip says into the address bar lands on the 404 page. Nothing on the
 * site links to the hyphenated form, so this is not a broken link - it is a spelling a reader can
 * reasonably guess. The alias answers on the host that cannot redirect (GitHub Pages), pointing at
 * the real page with a canonical and noindex so the duplicate never competes with it in an index; it
 * is deliberately absent from the sitemap. Cloudflare Pages takes the 301 in public/_redirects
 * instead, so pages.dev never serves this page at all. */
{
  const aliasDir = path.join(DIST, 'learn', 'maternal-child');
  fs.mkdirSync(aliasDir, { recursive: true });
  const target = '../maternal_child/';
  const alias = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Maternal-child nursing · NurseGulf</title>
<meta name="robots" content="noindex, follow" />
<link rel="canonical" href="${SITE_URL}learn/maternal_child/" />
<meta http-equiv="refresh" content="0; url=${target}" />
<style>h1{font-size:22px;margin:0 0 12px;font-weight:700}body{margin:0;background:#080e0f;color:#e6f6f3;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px;text-align:center}a{color:#5ee0c0}</style>
</head>
<body>
<h1>Maternal-child nursing</h1>
<p>This page has moved to <a href="${target}">Maternal-child nursing</a>.</p>
<script>location.replace("${target}" + location.search + location.hash);</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(aliasDir, 'index.html'), alias);
  console.log('prerender: alias page written for /learn/maternal-child/ -> ' + target);
}

/* A route that is in the sitemap and produced an empty #root is the defect this whole step exists to
   prevent: a crawler gets nothing and the sitemap told it the page was worth visiting. Fail loudly. */
/* rootOwnText strips the footer as well as the inline scripts, which is the difference between a
   guard and a decoration: every app route carries the founder footer inside #root, so the old
   question - "is there anything in #root at all" - was always yes and this loop could not fire. It
   now fires on a route whose block came back '' from every source, which is a page that serves a
   footer and nothing else. scripts/page-text-test.mjs holds the shape that made the old one useless. */
const empty = [];
for (const id of BLOCK_ROUTES) {
  const file = path.join(DIST, id, 'index.html');
  const served = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (!rootOwnText(served)) empty.push(id);
}
if (empty.length) {
  console.error('prerender: FAILED - these routes are in the sitemap but serve an empty #root: ' + empty.join(', '));
  process.exit(1);
}

/* The check above only asks whether anything at all landed inside #root. Every app route now carries
   the founder footer inside #root, so that check passes on a page whose content is a placeholder:
   the shell is never empty any more, which means "non-empty" stopped being a test of anything. For
   the routes listed for their rendered content, count the page's own text with the footer and the
   inline scripts removed, and refuse to publish a sitemap entry for a page that does not have it. */
/* The floor and the reading are in scripts/page-text.mjs, with the reasoning that belongs to them:
   149 is /credits/ measured, a proxy fitted to today's shortest page, and the honest response to a
   thin page that passes is to look at the page rather than raise the floor. */
/* Blind spot, recorded so nobody reads an exclusion as a statement about the page: this gate walks
   the app routes and reads their rendered body, so a static file copied into the build is measured
   as 0 characters however much text it carries. /privacy.html/ is excluded from the sitemap for
   that reason, not because the page is empty. */
const thin = [];
for (const r of APP_ROUTES_WITH_CONTENT) {
  const file = path.join(DIST, r.path, 'index.html');
  const served = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const own = rootOwnText(served);
  if (own.length < MIN_CONTENT_TEXT) thin.push(r.id + ' (' + own.length + ' chars of its own text)');
}
if (thin.length) {
  console.error('prerender: FAILED - in the sitemap with no content of their own: ' + thin.join(', '));
  process.exit(1);
}

/* The forms mirror is generated by forms/build.py, not by this build: it writes a complete page and
   the 46 documents beside it. Copy them so /forms/ is a real page in the served tree, and fail the
   build if the generator has not run, because a sitemap entry for a missing page is the defect the
   guard above exists to prevent. */
{
  const src = 'forms/index.html';
  if (!fs.existsSync(src)) {
    console.error('prerender: FAILED - forms/index.html is missing; run python3 forms/build.py all');
    process.exit(1);
  }
  const destDir = path.join(DIST, 'forms');
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(src, path.join(destDir, 'index.html'));
  const filesDir = 'forms/files';
  if (fs.existsSync(filesDir)) fs.cpSync(filesDir, path.join(destDir, 'files'), { recursive: true });
  /* forms.css was committed to main by hand once and nothing ever rebuilt it, so a change to the
     source copy would have shipped nothing while every status code stayed 200. The build copies it
     now, and fails if the source file has gone missing, because a page that links a stylesheet
     nobody publishes is the same defect in the other direction. */
  const formsCss = 'forms/forms.css';
  if (!fs.existsSync(formsCss)) {
    console.error('prerender: FAILED - forms/forms.css is missing; /forms/ links it');
    process.exit(1);
  }
  fs.copyFileSync(formsCss, path.join(destDir, 'forms.css'));
  /* forms/index.html is generated by forms/build.py, which in CI runs long after the bundler has
     hashed its assets. Any asset path it bakes in is the hash of the build that generated it, and it
     goes stale on the next deploy: the page then asks for a stylesheet that no longer exists, GitHub
     Pages answers with the SPA fallback as HTML, and the page renders unstyled while every status
     code looks healthy. So the build owns the reference, not the generator. Re-point whatever hashed
     site stylesheet the page names at the one this build actually wrote, and fail if the page names
     none, because then it would ship unstyled and nothing else would notice. */
  const homeHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  /* The hashed stylesheet sits under the build's own base, and the two trees differ: '/nursegulf/'
     on GitHub Pages, '/' on Cloudflare Pages. Deriving the pattern from BASE keeps this check
     honest in both trees; the literal path passed in one and failed in the other. */
  const cssPattern = (base) => new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'assets/index-[A-Za-z0-9_-]+\\.css');
  const cssMatch = homeHtml.match(cssPattern(BASE));
  if (!cssMatch) {
    console.error('prerender: FAILED - dist/index.html names no hashed site stylesheet, so the forms page cannot be pointed at one');
    process.exit(1);
  }
  const formsPath = path.join(destDir, 'index.html');
  const rawForms = fs.readFileSync(formsPath, 'utf8');
  const staleRefs = rawForms.match(/\/nursegulf\/assets\/index-[A-Za-z0-9_-]+\.css/g) || [];
  if (!staleRefs.length) {
    console.error('prerender: FAILED - forms/index.html names no site stylesheet to re-point at ' + cssMatch[0]);
    process.exit(1);
  }
  const repointed = rawForms.split(staleRefs[0]).join(cssMatch[0]);
  /* /forms/ was the one content page with no JSON-LD graph. Every page this build writes carries the
     same Organization, Person, WebSite and ImageObject with the same @id; the forms page is written by
     forms/build.py and copied here, so it carried none, and a crawler reading it found a page with no
     publisher and no breadcrumb. Measured on the served page 21 December 2026: zero ld+json blocks
     against one on every other content page. The graph goes in here rather than in the generator
     because this is the step that owns the file's head and knows the build's own hashes. */
  const formsGraph = SITE_GRAPH_OUT ? graphJson() : '';
  let withGraph = repointed;
  /* ONE BLOCK, AND IT IS THE SITE GRAPH. On 23 December 2026 /forms/ carried the graph TWICE on
     pages.dev and once on github.io. forms/build.py had begun writing the graph into the page itself,
     and this step added a second copy of the same graph - byte-identical, adjacent, saying nothing a
     crawler can use twice. The a11y workflow's head-signature check went red on /forms/ alone, and the
     publisher's CI gate keys on the head sha, so a red head stalled publishes; it appeared and vanished
     between runs because it only showed once the duplicated build had reached pages.dev (red at 06:18Z,
     06:28Z and 08:39Z, green at 07:58, 08:03, 08:13 and 08:15).
     The insertion now asks whether a block is already there - the guard scripts/site-graph.mjs uses,
     and true wherever it runs - and the checks below refuse a page with none AND a page with two, so a
     generator that starts writing a graph again fails the build instead of shipping a duplicate. */
  const blocksOf = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (formsGraph && blocksOf(withGraph).length === 0) {
    if (!withGraph.includes('</head>')) {
      console.error('prerender: FAILED - forms/index.html has no </head>, so the JSON-LD graph cannot be added');
      process.exit(1);
    }
    withGraph = withGraph.replace('</head>', '  <script type="application/ld+json">' + formsGraph + '</script>\n</head>');
  }
  const formsBlocks = blocksOf(withGraph);
  if (formsBlocks.length !== 1) {
    console.error('prerender: FAILED - /forms/ carries ' + formsBlocks.length + ' JSON-LD block(s), expected exactly 1');
    process.exit(1);
  }
  let formsTypes = [];
  try {
    formsTypes = ((JSON.parse(formsBlocks[0])['@graph']) || []).map((n) => n['@type']);
  } catch (e) {
    console.error('prerender: FAILED - the /forms/ JSON-LD block is not valid JSON: ' + e.message);
    process.exit(1);
  }
  const formsMissing = ['Organization', 'Person', 'WebSite'].filter((t) => !formsTypes.includes(t));
  if (formsMissing.length) {
    console.error('prerender: FAILED - the /forms/ JSON-LD block is not the site graph; missing '
      + formsMissing.join(', ') + ' (it carries ' + formsTypes.join(', ') + ')');
    process.exit(1);
  }
  fs.writeFileSync(formsPath, withGraph);
  const served = withGraph;
  if (!/<tr|<li/.test(served)) {
    console.error('prerender: FAILED - forms/index.html has no document rows in it');
    process.exit(1);
  }
  written++;
}

/* The library is assembled before the coverage check, not after it: coverage counts the pages in
   the build, and a section written afterwards is a section the check cannot see. It reported 146
   pages the first time these pages moved out of public/, which is the check quietly losing its
   subject. */
/* The ICU drug library: the library's generator owns each page body, this owns the document around
   it. The stylesheet is emitted from the site's own tokens plus the drug shapes, so the section
   cannot drift away from the palette the rest of the site uses. */
try {
  const css = fs.readFileSync(path.join('src', 'tokens.css'), 'utf8') + '\n' + fs.readFileSync(path.join('src', 'drugs.css'), 'utf8');
  /* The index is a page of the library, so the same shell builds it: one owner for the document
     around it, one stylesheet, and the same nav a drug page carries. */
  const idx = buildDrugIndex({ css });
  console.log(idx.missing
    ? 'drug-index: no icu-drugs.json in the tree, nothing to build'
    : `drug-index: ${idx.cards} card(s) in ${idx.groups} group(s), built from the records`);
  const drugs = buildDrugLibrary({ css });
  console.log(drugs.missing
    ? 'drug-shell: no fragments in the tree, nothing to assemble'
    : `drug-shell: ${drugs.pages} drug page(s) assembled with the site shell and one stylesheet`);
} catch (err) {
  console.error('drug-shell: ' + err.message);
  process.exit(1);
}

/* Reverse coverage, the check that runs last and the one that matters most: every page in the build
   is either listed in the sitemap or excluded with a written reason. Before this existed, 33 served
   pages were missing from a 15-URL sitemap and every other guard passed, because they all started
   from the list rather than from what the build actually wrote. */
const coverage = checkCoverage(DIST, { listed: sitemapPaths(), excluded: EXCLUDED_FROM_SITEMAP });
if (!coverage.ok) {
  console.error(coverage.message);
  process.exit(1);
}

/* The sitemap has to be a superset of the pages this build just wrote. It comes from a separate
   step against the same route list, so a build that ran without that step would publish a sitemap
   missing the newest route - a page that exists and is listed nowhere, which is the defect this
   whole family of checks exists for. Comparing the file on disk to the pages written in this pass
   is the one comparison here where both sides are artefacts rather than lists. */
const sitemapFile = path.join(DIST, 'sitemap.xml');
const locs = new Set();
if (fs.existsSync(sitemapFile)) {
  for (const m of fs.readFileSync(sitemapFile, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    locs.add(m[1].trim().replace(SITE_URL, '').replace(/\/$/, ''));
  }
}
const unlisted = PRERENDER_ROUTES.map((r) => r.path).filter((p) => !locs.has(p));
if (!fs.existsSync(sitemapFile) || unlisted.length) {
  console.error(
    'prerender: the sitemap is not a superset of the pages this build wrote: ' +
      (fs.existsSync(sitemapFile) ? unlisted.join(', ') : 'there is no sitemap.xml in dist at all')
  );
  process.exit(1);
}

console.log(`prerender: ${written} page(s) written, ${appPages} app route page(s), 404.html copied`);
console.log(`prerender: coverage ok - ${coverage.served} page(s) served, ${coverage.listed} in the sitemap, ${coverage.excluded} excluded with a reason`);

/* The catalogue containers this pass just wrote have to carry the mark the gate reads. The gate
   exempts [data-browse], so a container that lost it would put a wall back in front of the
   reading; the check runs on the artefact in the pass that produced it, which is why it lives
   here rather than as another step on the build line. */
await import('./check-browse-marks.mjs');


/* The section screens' own words, written for the app to render. The block above and this file come
   from the same function, so a reader with scripts on and a crawler without one are told the same
   thing - the app used to render the sentence without its topic clause and the next steps without
   the drug-library line, because it built them a second time from different data. */
{
  const n = writeLearnFacts(DIST, SECTION_FACTS);
  console.log(`prerender: section facts for ${n} section screen(s) written to ${DIST}/bank/section-facts.json`);
}

/* Withdrawn images leave the artefact here, after every page is written and before the link
   check runs, so a page that still points at one fails the build instead of shipping a 404. */
await import('./exclude-withdrawn.mjs');

/* A retired card's photographs leave the artefact too. A static host cannot unpublish a file by
   hiding the card that showed it, and a removed hospital's frames sitting at a guessable path is
   the same problem one step further down. Unlike a withdrawal, a retired card gets a plain 404 and
   no placeholder: he chose not to be associated with the hospital, so there is nothing to explain
   at that URL. */
await import('./exclude-retired.mjs');

/* THE ROUTE'S OWN STYLESHEET GOES IN THE PRERENDERED HEAD.
   Until 21 December 2026 a prerendered page carried only the app's stylesheet, so a route's CSS
   arrived with its chunk. In that gap the page was unstyled markup: on /interview/ the 55 photo
   cards were a block stack in a 3,104 px document, so every one of the 53 lazy images sat inside the
   browser's lazy margin and all of them loaded at once - 1,703 KB before a scroll, on a page where
   exactly one card was in the first viewport. With the stylesheet in the head the grid is laid out
   from the first paint and lazy means lazy.

   Which stylesheet belongs to which page is DERIVED, not listed. A route -> css table would be a
   second copy of the truth that somebody has to keep in step, which is the defect this repository
   keeps paying for; instead a route stylesheet is linked when the page's own markup uses its class
   names. Three distinct classes is the bar, which is far above coincidence and far below a whole
   screen. */
{
  const assetsDir = path.join(DIST, 'assets');
  /* cf-root keeps the previous build's chunks in assets-prev/ so a cached page's hashed URLs keep
     resolving, and the build puts them beside the new ones - which is why a page can see two route
     sheets, and why the choice below is by match rather than by presence. */
  const routeCss = fs.readdirSync(assetsDir)
    .filter((f) => f.endsWith('.css') && !f.startsWith('index-'))
    .map((f) => {
      const css = fs.readFileSync(path.join(assetsDir, f), 'utf8');
      const classes = new Set();
      for (const m of css.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(m[1]);
      return { file: f, classes };
    });
  const pages = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (!/^(assets|bank|auth|intro|photos|fonts|documents|forms)$/.test(e.name)) walk(path.join(dir, e.name));
      } else if (e.name === 'index.html') pages.push(path.join(dir, e.name));
    }
  };
  walk(DIST);
  let linked = 0;
  for (const file of pages) {
    let html = fs.readFileSync(file, 'utf8');
    if (!html.includes('</head>')) continue;
    const used = new Set();
    for (const m of html.matchAll(/class="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) if (c) used.add(c);
    /* The page's own stylesheet is the one that matches most of its classes - Interview 15, Books 19
       on the pages that own them - and a page that shares a handful of class names with another
       route's stylesheet is not that route. Every candidate clears 5, which is far above the
       incidental overlap every page shows.

       THE BEST MATCH USED TO BE TAKEN FROM 3 UP (removed 22 December 2026 on main's instruction).
       Seven pages sat exactly at 3 - /courses/, /diplomas/, /events/, /jobs/, /plan/, /ready/ and
       /scholarships/ - all matching pathways-Dho5O4_p.css, and each of them was proved inert: with
       that sheet blocked, document height and nav state were identical. A page that gains nothing
       from a stylesheet should not carry it, and the fix for a page the rule gets wrong is to let it
       fall back, never to tune the threshold until the visible ones pass. The allowance existed to
       catch a page whose own sheet matched only 3 classes; no page in the build does that, so it was
       buying the seven pages nothing and costing them a request each. */
    const scored = routeCss
      .map((r) => ({ file: r.file, hit: [...r.classes].filter((c) => used.has(c)).length }))
      .sort((a, b) => b.hit - a.hit);
    /* THE PAGE'S OWN STYLESHEET IS THE ONE THAT MATCHES MOST OF ITS CLASSES - one sheet, the best
       match, not every candidate that clears a bar. Linking every candidate was the defect: cf-root
       keeps the previous build's chunks in assets-prev/ beside the new ones, so /interview/ had two
       Interview sheets to choose from (15 of the page's classes on the current one, 14 on the stale
       one) and linked both - 61 pages carrying a second, 11,938-byte sheet this build never emitted.
       Excluding assets-prev names instead was tried and was wrong in the other direction: a chunk
       whose content did not change keeps its hash, so /books lost its own sheet because the file was
       in both places. The best match needs neither a list nor a guess - the page decides. */
    const need = scored.filter((r) => r.hit >= 5).slice(0, 1);
    if (!need.length) continue;
    const links = need.map((r) => '<link rel="stylesheet" crossorigin href="' + BASE + 'assets/' + r.file + '">').join('\n  ');
    /* THIS STEP OWNS THE ROUTE-STYLESHEET LINKS IN THE HEAD, SO IT REPLACES THEM RATHER THAN ADDING
       TO THEM. On a fresh build the head carries none and this is the same append it always was. On a
       build whose pages came from a previous publish - cf-root's do - the head already carries what
       the last build put there, and appending again produced THREE stylesheets on /interview/: the
       app's, the current Interview chunk, and an older Interview chunk that exists in no current build
       at all (11,938 bytes, 200 on pages.dev, 404 on github.io, linked on 61 pages). Found on
       22 December by scripts/check-head-signature.mjs comparing the head of all 258 routes on both
       hosts. Removing what a previous run of this same step wrote, before writing what this run
       derives, is the difference between a link list and an accumulation. */
    const withoutOld = html.replace(/[ \t]*<link rel="stylesheet" crossorigin href="[^"]*assets\/(?!index-)[^"]*\.css">\n?/g, '');
    fs.writeFileSync(file, withoutOld.replace('</head>', '  ' + links + '\n</head>'));
    linked += 1;
  }
  console.log(`prerender: route stylesheet linked in ${linked} of ${pages.length} page(s)`);
}

/* THE ORGANIZATION NODE ON EVERY PAGE, NOT ON THE ONES THAT HAPPENED TO BE GENERATED BY REACT
   (26 December 2026). A board measured Organization structured data on 117 pages and absent on 141.
   The graph is injected by the app's own head, so every page the React template renders carries it and
   the static HTML in public/ - 404, privacy, pay, the ICU library, the verification file - carries
   none. A search engine reads that absence as "this page belongs to no organisation".
   This pass adds the same graph, once, to any served page that has none. It never rewrites a page that
   already carries one: the /forms/ duplicate of 23 December came from two steps both believing they
   owned the block, and the fix there was to ask first. Two exclusions, both deliberate: the Google
   verification file is a token for a console, not a page, and /learn/maternal-child/ is a page this
   lane is told not to touch. */
{
  const graph = graphJson();
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : (e.name.endsWith('.html') ? [full] : []);
  });
  let added = 0;
  let already = 0;
  let skipped = 0;
  for (const file of walk(DIST)) {
    const rel = file.slice(DIST.length + 1);
    if (/^google.*\.html$/.test(rel) || rel.startsWith('learn/maternal-child/')) { skipped += 1; continue; }
    const html = fs.readFileSync(file, 'utf8');
    if (/<script type="application\/ld\+json">/.test(html)) { already += 1; continue; }
    if (!html.includes('</head>')) { skipped += 1; continue; }
    fs.writeFileSync(file, html.replace('</head>', '  <script type="application/ld+json">' + graph + '</script>\n</head>'));
    added += 1;
  }
  console.log(`prerender: site graph added to ${added} page(s) that had none (${already} already carried one, ${skipped} skipped)`);
}
