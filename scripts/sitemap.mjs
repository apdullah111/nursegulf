/**
 * Emits public/sitemap.xml and public/robots.txt.
 *
 * The URL list is not written here. It comes from scripts/routes.mjs, the same list the prerender
 * step consumes, so the sitemap can only ever contain pages that exist as real HTML with their own
 * title and description.
 *
 * This comment used to say that every client-rendered page was deliberately absent. That was true
 * until patches 3 to 5 gave those pages real text in their served HTML; they are listed now, and the
 * ones that are still absent are named in EXCLUDED_FROM_SITEMAP with a reason. scripts/coverage.mjs
 * enforces that both ways round: a served page that is in neither place fails the build.
 */
import fs from 'fs';
import { SITEMAP_ROUTES } from './routes.mjs';
import { SITE_URL } from './site.mjs';

const BASE = SITE_URL;

const today = new Date().toISOString().slice(0, 10);
const all = SITEMAP_ROUTES;
const body = all.map((r) => {
  /* A path that names a file keeps its name: the drug library serves drugs/<slug>.html, and a
     trailing slash would advertise a directory the build never writes. */
  const suffix = !r.path || r.path.endsWith('.html') ? '' : '/';
  const loc = r.path ? `${BASE}${r.path}${suffix}` : BASE;
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`;
}).join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/sitemap.xml', xml);
fs.writeFileSync('public/robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${BASE}sitemap.xml\n`);
console.log(`sitemap: ${all.length} url(s) written from scripts/routes.mjs`);
