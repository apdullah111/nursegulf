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
import { SITEMAP_ROUTES, EXCLUDED_FROM_SITEMAP } from './routes.mjs';
import { SITE_URL } from './site.mjs';
import { writeText } from './write-guard.mjs';

const BASE = SITE_URL;

const today = new Date().toISOString().slice(0, 10);
const all = SITEMAP_ROUTES;
const body = all.map((r) => {
  /* A route may name its public address separately from the file it writes: the drug library writes
     drugs/<slug>.html and Cloudflare 308s that to drugs/<slug>, so the loc is the extensionless one
     and the file path is only what the link checker looks for. Everything else gets a trailing
     slash, because those are directories with an index.html. */
  const target = r.loc || r.path;
  /* A route that names its own public address states it exactly: the drug loc is
     drugs/<slug> with no trailing slash, because a slash there is another redirect. */
  const suffix = r.loc || !target || target.endsWith('.html') ? '' : '/';
  const loc = target ? `${BASE}${target}${suffix}` : BASE;
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`;
}).join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
fs.mkdirSync('public', { recursive: true });
writeText('public/sitemap.xml', xml);
writeText('public/robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${BASE}sitemap.xml\n`);

/* The exclusions are an OUTPUT, not a private decision. The served-tree audit runs on the deployed
   tree, which has no scripts/ and cannot read routes.mjs, so on 26 December it judged every unlisted
   page a fault and named eleven pages that each have a written reason in routes.mjs. Writing the list
   beside the sitemap lets that audit read the repository's answer instead of inventing its own. */
writeText('public/sitemap-excluded.json', JSON.stringify(
  Object.entries(EXCLUDED_FROM_SITEMAP).map(([path, reason]) => ({ path, reason })), null, 1) + '\n');console.log(`sitemap: ${all.length} url(s) written from scripts/routes.mjs`);
