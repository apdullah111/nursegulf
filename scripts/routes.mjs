/**
 * The one list of pages that get their own HTML file, and therefore the one list the sitemap is
 * built from.
 *
 * src/prerender.tsx owns the rendering and exports PRERENDER_ROUTES. This list has to say the same
 * thing, in the same order, and scripts/prerender.mjs fails the build if the two ever disagree, so
 * a sitemap cannot advertise an app shell and cannot miss a page that was prerendered.
 *
 * id         route id, also the key in scripts/route-meta.json (title and description)
 * path       path relative to the site root, '' for the landing page
 * priority   sitemap hint only
 * changefreq sitemap hint only
 */
import fs from 'node:fs';

/* The interview section is data, not a list. public/interview/bank.json holds the collections and
   the hub renders every one of them, so the pages have to be every one of them as well. Deriving it
   here is what stops this being a second copy of the bank that somebody has to remember to edit: the
   'general' collection sat in the bank with 24 items and a tile on /interview/ and had no page,
   because this list and the prerender's were both filtered to kind === 'hospital', and the two
   agreed with each other. The section is heading for forty or fifty collections, so this is a loop.
   If the bank is missing, this throws here rather than quietly listing fewer pages. */
const INTERVIEW_COLLECTIONS = JSON.parse(
  fs.readFileSync(new URL('../public/interview/bank.json', import.meta.url), 'utf8'),
).collections || [];

/* A hospital is published only when its record names its own exterior cover, photos/<id>.webp.
   One without a cover gets no page and no sitemap entry; its collection stays in the bank so that
   adding the cover publishes it again. src/prerender.tsx and src/interview.ts apply the same rule. */
const heroMode = (c) => {
  const cover = (c.photos || []).some((p) => p && p.src === `photos/${c.id}.webp`);
  const declared = c.hero;
  /* Same rule as src/interview.ts: a cover wins, and a mark is published only when the record
     declares one. Nothing is inferred from the presence of a logo. */
  if (declared === 'mark') return c.logo ? 'mark' : cover ? 'photo' : 'none';
  if (cover) return 'photo';
  return 'none';
};
/* A retired record is not published at all. The retire flag is the one place a card is taken off
   the wall, and a page that keeps answering 200 for a hospital the owner removed is worse than no
   removal: it looks done and it is not. So the flag gates the page and the sitemap entry here, and
   src/prerender.tsx applies the same rule. */
const isPublished = (c) => !c.retired && (c.kind !== 'hospital' || heroMode(c) !== 'none');

const interviewRoutes = () =>
  INTERVIEW_COLLECTIONS.filter(isPublished).map((c) => ({
    id: `interview/${c.id}`,
    path: `interview/${c.id}`,
    priority: '0.8',
    changefreq: 'monthly',
  }));

export const ROUTES = [
  { id: 'home', path: '', priority: '1.0', changefreq: 'weekly' },
  { id: 'pathways', path: 'pathways', priority: '0.9', changefreq: 'monthly' },
  { id: 'documents', path: 'documents', priority: '0.9', changefreq: 'weekly' },
  { id: 'interview', path: 'interview', priority: '0.9', changefreq: 'monthly' },
  ...interviewRoutes(),
  { id: 'jobs', path: 'jobs', priority: '0.7', changefreq: 'weekly' },
  { id: 'scholarships', path: 'scholarships', priority: '0.7', changefreq: 'weekly' },
  { id: 'courses', path: 'courses', priority: '0.6', changefreq: 'monthly' },
  { id: 'events', path: 'events', priority: '0.6', changefreq: 'weekly' },
  { id: 'egypt', path: 'pathway/egypt', priority: '0.8', changefreq: 'monthly' },
  { id: 'snle', path: 'pathway/snle', priority: '0.8', changefreq: 'monthly' },
  { id: 'nclex', path: 'pathway/nclex', priority: '0.8', changefreq: 'monthly' },
  { id: 'india', path: 'pathway/india', priority: '0.8', changefreq: 'monthly' },
  /* The Gulf Ready report. Public as a page because it explains the product, but it renders a
     verdict only from a sitting held in memory, so a crawler sees the explanation and no scores. */
  /* A builder, but a page a reader lands on from a shared link, so it needs its own HTML: the
     answers live in the query string and the shell has to answer 200 before the app runs. */
  { id: 'plan', path: 'plan', priority: '0.8', changefreq: 'monthly' },
  { id: 'ready', path: 'ready', priority: '0.8', changefreq: 'monthly' },
];

/**
 * App routes that are rendered by React but now ship a real block of content in their served HTML,
 * so they may be listed in the sitemap. A route belongs here only when scripts/app-blocks.mjs gives
 * it a block: the prerender step fails the build if one of these ends up with an empty #root, which
 * is what keeps the sitemap from advertising a shell.
 */
export const APP_ROUTES_WITH_BLOCKS = [
  { id: 'practice', path: 'practice', priority: '0.9', changefreq: 'monthly' },
  { id: 'mock', path: 'mock', priority: '0.9', changefreq: 'monthly' },
  { id: 'learn', path: 'learn', priority: '0.8', changefreq: 'monthly' },
  { id: 'cases', path: 'cases', priority: '0.8', changefreq: 'monthly' },
];

/**
 * Every served page that is deliberately NOT in the sitemap, with the reason. scripts/coverage.mjs
 * walks the built tree and fails the build if it finds a page in neither the sitemap lists nor this
 * map - that is the check that would have caught the 33 pages served but unlisted before patches 4
 * and 5. An entry here whose page the build no longer writes fails too, so this cannot rot.
 *
 * A page belongs here for one of three reasons, and the reason is part of the record:
 *   - it duplicates another page and canonicalises to it (study)
 *   - it has nothing to state yet because its feed was never published (diplomas)
 *   - it must not be indexed at all (the state pages) or is not a page (static files)
 */
export const EXCLUDED_FROM_SITEMAP = {
  'practice/all': 'Alias of /practice/: all is the default section id, so it is the same screen and canonicalises to /practice/. Served so a direct GET answers with the app instead of the host 404.',
  study: 'Alias of /learn/. The router pushes learn and /study/ canonicalises to it, so there is no separate content and no separate entry.',
  mistakes: 'Noindex state page: the items this visitor missed.',
  progress: "Noindex state page: this visitor's own analytics.",
  'privacy.html': 'A static file, not a route: linked from every footer, and the content gate measures 0 characters of its own text, so the sitemap refuses it until the page carries real text of its own.',
  /* The old reason here said this page serves 0 characters of its own text. That stopped being true when
     scripts/page-blocks.mjs was given real copy for it: /exam/ now carries 196 words of its own in the
     served HTML and clears the content gate. The page stays unlisted because of what it is, not because it
     is thin: a utility screen an attempt runs in, reachable from the mock page and from a sitting in
     progress, and not a destination anybody should land on from a search result. Listing it is a product
     decision that has not been taken, and the reason is written here so the next reader does not measure
     the page, find it thick, and assume the entry is stale. */
  exam: 'Utility screen: the timed shell an attempt runs in, reached from the mock page or from a sitting in progress. It is not thin - it carries 196 words of its own in the served HTML - and it is unlisted because it is not a destination, which is a product decision rather than a content gate.',
  'google85fec6de9fe1ed19.html': 'Search Console verification file, not a page.',
  '404.html': 'The GitHub Pages not-found document, which must never be indexed.',
  redeem: 'Noindex state page: the address the activation letter names, so a code can be entered from a link. Its content is the account dialog.',
  admin: 'The owner activation-code desk. Noindex, disallowed in robots.txt, not linked from the site, and refused by the database to anyone but the owner.',
  pay: 'The free page: what used to be the transfer page now says nothing is sold and an account opens everything. Noindex on purpose - it is reached from a saved link or the account, not from a search result.',
  diplomas: 'Its feed has never been published, so the page states one fact - there are none yet - and measures 112 characters of its own text, under the sitemap content floor. Served for the footer and for a direct link, unlisted until the feed publishes.',
  results: 'Noindex state page: the score and review for the attempt this visitor just finished, rendered from the record in their own browser. Served so a direct GET answers with the app instead of the host 404 - it used to be the only route reached by finishing an exam and the only one with no page - and unlisted because there is nothing here for anyone but the person who sat it.',
  'interview/abu-el-rish': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/ain-shams': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/al-hussein': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/al-masarra-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/al-nahdha-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/al-salam': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/al-salam-international-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/al-wakra-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/alexandria-university-hospitals': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/american-hospital-dubai': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/aspetar-doha': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/badr-al-samaa-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/burjeel-medical-city': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/doha-clinic-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/dr-sulaiman-al-habib-riyadh': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/dusseldorf-university-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/foothills-medical-centre': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/hadi-clinic': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/international-medical-center': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/kasr-al-ainy': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/kfmc': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/kfsh-dammam': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/manchester-royal-infirmary': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/mediclinic-city-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/mount-sinai-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/muscat-private-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/nasser-institute': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/ncccr-doha': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/nci-cairo': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/new-mowasat-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/ronald-reagan-ucla-medical-center': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/royal-free-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/royal-liverpool-university-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/royal-victoria-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/sohar-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/sultan-qaboos-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/tan-tock-seng-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/tubingen-university-hospital': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
  'interview/ucsf-medical-center': "Tombstone: a retired hospital path, deployed once so an edge cache holding the deleted page replaces it, then removed in the next publish. Noindex, not a destination.",
};

/**
 * Pages that are neither SSR routes nor app blocks: their HTML is generated by another step and
 * copied into the build. /forms/ is written by forms/build.py and copied by the prerender step,
 * which fails the build if the page is not there - so the sitemap entry below can never point at a
 * file that does not exist.
 */
/* The drug library: an index plus one page per body fragment. The pages themselves are written by
   scripts/drug-shell.mjs at prerender time from public/drugs/fragments, so the fragments are what
   decides the sitemap. This used to derive from the documents in public/drugs, which worked while
   the documents were source and silently emptied the section out of the sitemap the day they became
   build output. Derived rather than listed, for the same reason as before: a hand list goes stale
   the first time the library grows. */
const DRUG_DIR = new URL('../public/drugs/fragments/', import.meta.url);
const drugRoutes = () => {
  const index = { id: 'drugs', path: 'drugs', priority: '0.8', changefreq: 'monthly' };
  if (!fs.existsSync(DRUG_DIR)) return [index];
  const pages = fs.readdirSync(DRUG_DIR)
    .filter((f) => f.endsWith('.html'))
    .sort()
    /* The library writes flat files, drugs/<slug>.html, and Cloudflare answers a request for that
       file with a 308 to the extensionless URL - so the .html is a file name, not a public address.
       `path` stays the file (the link checker needs to find it), `loc` is what the sitemap prints:
       139 of the 246 entries pointed at a redirect before this. */
    .map((f) => ({ id: `drugs/${f.slice(0, -5)}`, path: `drugs/${f}`, loc: `drugs/${f.slice(0, -5)}`, priority: '0.6', changefreq: 'yearly' }));
  return [index, ...pages];
};

export const EXTRA_ROUTES = [
  { id: 'forms', path: 'forms', priority: '0.8', changefreq: 'monthly' },
  /* /about/ is a static file, not a route: public/about/index.html, written by the lane that owns the
     page and copied into the build by vite like any other public file. It is listed because it is a
     real destination with its own words in the served HTML - the founder's page, reached from every
     footer - which is exactly what the two lists below are for. Without an entry here the coverage
     check fails the build rather than letting the page ship orphaned, which is how this entry came to
     be written. */
  { id: 'about', path: 'about', priority: '0.5', changefreq: 'monthly' },
  ...drugRoutes(),
];

/**
 * The twelve section ids, in taxonomy order. scripts/section-blocks.mjs writes a block for each of
 * them on both screens, so this list and that module cannot disagree about what exists.
 */
const SECTION_IDS = [
  'adult', 'maternal_child', 'fundamentals', 'management',
  'management_of_care', 'pharmacology', 'physiological_adaptation', 'safety_infection',
  'reduction_risk', 'basic_care', 'health_promotion', 'psychosocial',
];

/**
 * App routes that serve a block of real content in their own HTML, and are therefore allowed in the
 * sitemap. They are not in ROUTES (that is the SSR list, asserted against PRERENDER_ROUTES) and not
 * in APP_ROUTES_WITH_BLOCKS (those carry a written block from scripts/app-blocks.mjs). The bar is
 * mechanical: the guard in scripts/prerender.mjs strips the shell's founder footer and the inline
 * scripts, and refuses to publish a sitemap entry for a route with less than MIN_CONTENT_TEXT
 * characters of its own text. That constant is 149, not the 150 an earlier version of this comment
 * claimed; read it in scripts/prerender.mjs rather than trusting a number written here.
 * A sitemap entry for a page whose content only appears after JavaScript runs is a thin page with a
 * promise attached.
 *
 * Measured on the served site, 8 Dec 2026, own text inside #root with the footer stripped:
 *   credits 149, which is exactly the floor, so it is listed by one character
 *   cv 0, diplomas 0, sim 0 (they render 686, 568 and 1,652 characters for a visitor, and nothing
 *     at all for a crawler)
 * The list below is no longer empty: it carries the 24 section pages and the pages written by
 * scripts/page-blocks.mjs. It was empty when the paragraph above was first written, and a comment
 * saying "it stays empty" outlived the fact by long enough to send a reader looking for a guard
 * that was already working.
 */
export const APP_ROUTES_WITH_CONTENT = [
  ...SECTION_IDS.flatMap((id) => [
    { id: `practice/${id}`, path: `practice/${id}`, priority: '0.6', changefreq: 'monthly' },
    { id: `learn/${id}`, path: `learn/${id}`, priority: '0.6', changefreq: 'monthly' },
  ]),
  /* Written by scripts/page-blocks.mjs. /diplomas/ is not here: its feed has never been published,
     so the page has no fact to state beyond "there are none yet". */
  { id: 'cv', path: 'cv', priority: '0.7', changefreq: 'monthly' },
  { id: 'sim', path: 'sim', priority: '0.6', changefreq: 'monthly' },
  { id: 'books', path: 'books', priority: '0.6', changefreq: 'monthly' },
  { id: 'credits', path: 'credits', priority: '0.3', changefreq: 'yearly' },
  /* /diplomas/ is deliberately not listed. Its feed has never been published, so the page states
     one fact - there are none yet - and the sitemap gate measured it at 112 characters of its own
     text, under the 149 floor. Listing it would advertise a section with nothing behind it, which
     is the same promise an empty tab makes. It is served (the footer reaches it) and recorded in
     EXCLUDED_FROM_SITEMAP with that reason. It returns to this list the day the feed publishes. */
];

/**
 * The four lists above, in the order the sitemap writes them. This is the one thing scripts/
 * sitemap.mjs and the coverage check in scripts/prerender.mjs both read, so the sitemap and the check
 * cannot disagree about what is listed.
 */
export const SITEMAP_ROUTES = [
  ...ROUTES,
  ...APP_ROUTES_WITH_BLOCKS,
  ...APP_ROUTES_WITH_CONTENT,
  ...EXTRA_ROUTES,
];

/** The paths the sitemap will contain, '' for the site root. */
export const sitemapPaths = () => SITEMAP_ROUTES.map((r) => r.path || '');
