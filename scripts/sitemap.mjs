/**
 * Emits public/sitemap.xml and public/robots.txt.
 *
 * The URL list is not written here. It comes from scripts/routes.mjs, the same list the prerender
 * step consumes, so the sitemap can only ever contain pages that exist as real HTML with their own
 * title and description. Pages the app renders on the client (practice, mock, learn, mistakes,
 * progress, exam, cases, diplomas, cv, credits) are shell copies and are deliberately absent: a
 * sitemap that lists a page whose HTML is the home page teaches a crawler the site is thin.
 *
 * scripts/prerender.mjs fails the build if routes.mjs and PRERENDER_ROUTES drift apart.
 */
import fs from 'fs';
import { ROUTES, APP_ROUTES_WITH_BLOCKS, EXTRA_ROUTES } from './routes.mjs';
import { SITE_URL } from './site.mjs';

const BASE = SITE_URL;

const today = new Date().toISOString().slice(0, 10);
const all = [...ROUTES, ...APP_ROUTES_WITH_BLOCKS, ...EXTRA_ROUTES];
const body = all.map((r) => {
  const loc = r.path ? `${BASE}${r.path}/` : BASE;
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`;
}).join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/sitemap.xml', xml);
fs.writeFileSync('public/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);
console.log(`sitemap: ${all.length} url(s) written from scripts/routes.mjs`);
