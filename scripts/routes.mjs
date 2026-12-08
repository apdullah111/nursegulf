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
export const ROUTES = [
  { id: 'home', path: '', priority: '1.0', changefreq: 'weekly' },
  { id: 'pathways', path: 'pathways', priority: '0.9', changefreq: 'monthly' },
  { id: 'jobs', path: 'jobs', priority: '0.7', changefreq: 'weekly' },
  { id: 'scholarships', path: 'scholarships', priority: '0.7', changefreq: 'weekly' },
  { id: 'courses', path: 'courses', priority: '0.6', changefreq: 'monthly' },
  { id: 'events', path: 'events', priority: '0.6', changefreq: 'weekly' },
  { id: 'egypt', path: 'pathway/egypt', priority: '0.8', changefreq: 'monthly' },
  { id: 'snle', path: 'pathway/snle', priority: '0.8', changefreq: 'monthly' },
  { id: 'nclex', path: 'pathway/nclex', priority: '0.8', changefreq: 'monthly' },
  { id: 'india', path: 'pathway/india', priority: '0.8', changefreq: 'monthly' },
];
