/**
 * Emits public/sitemap.xml and public/robots.txt.
 *
 * A fragment (#/pathway/snle) is not a page to a crawler, so the pathway routes are listed here
 * but switched off until the router serves real paths and the pages are prerendered. Flipping
 * `live` to true is the whole change; nothing else in this file needs to move.
 */
import fs from 'fs';

const BASE = 'https://apdullah111.github.io/nursegulf/';

const ROUTES = [
  { path: '', priority: '1.0', changefreq: 'weekly', live: true },
  { path: 'pathways/', priority: '0.9', changefreq: 'monthly', live: true },
  { path: 'pathway/egypt/', priority: '0.8', changefreq: 'monthly', live: true },
  { path: 'pathway/snle/', priority: '0.8', changefreq: 'monthly', live: true },
  { path: 'pathway/nclex/', priority: '0.8', changefreq: 'monthly', live: true },
  { path: 'pathway/india/', priority: '0.8', changefreq: 'monthly', live: true },
  /* the app's own screens: real pages now that each has an index.html */
  { path: 'practice/', priority: '0.9', changefreq: 'weekly', live: true },
  { path: 'mock/', priority: '0.9', changefreq: 'weekly', live: true },
  { path: 'learn/', priority: '0.9', changefreq: 'weekly', live: true },
  { path: 'mistakes/', priority: '0.6', changefreq: 'weekly', live: true },
  { path: 'progress/', priority: '0.6', changefreq: 'weekly', live: true },
  { path: 'exam/', priority: '0.6', changefreq: 'monthly', live: true },
  { path: 'cases/', priority: '0.7', changefreq: 'weekly', live: true },
  { path: 'diplomas/', priority: '0.5', changefreq: 'monthly', live: true },
];

const live = ROUTES.filter((r) => r.live);
const today = new Date().toISOString().slice(0, 10);
const body = live
  .map(
    (r) =>
      `  <url>\n    <loc>${BASE}${r.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
  )
  .join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/sitemap.xml', xml);
fs.writeFileSync('public/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);
console.log(`sitemap: ${live.length} url(s) written`);
