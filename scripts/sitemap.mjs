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
 *
 * A SECOND FILE FOR THE MIRROR HOST, FROM THIS SAME LIST (31 December 2026). sitemap-github.xml carries
 * the same 258 routes with only the origin swapped, because Google has never fetched the pages.dev
 * sitemap - 72 hours after submission it still reads could-not-fetch with no read date - while it has
 * crawled and indexed github.io once. A sitemap on the mirror host, submitted under that property, gives
 * it a second set of URLs to crawl, and every one of those pages declares the pages.dev URL as its
 * canonical, so a crawl of the mirror is a crawl that discovers the real site.
 *
 * It is generated HERE and not by a second program, so the two files cannot drift: one route list, one
 * set of suffix rules, one date, two origins. The origin is swapped and nothing else is touched - not the
 * trailing slashes (the mirror 301s /pathways to /pathways/, so an entry without the slash would hand a
 * crawler a redirect), not the order, not the case. The existing sitemap.xml and robots.txt are
 * unchanged: robots.txt is only read at the host root, which belongs to another repository, so the
 * mirror's discovery path is the Search Console submission and not a robots line.
 */
import fs from 'fs';
import { SITEMAP_ROUTES, EXCLUDED_FROM_SITEMAP } from './routes.mjs';
import { SITE_URL, SITE_ORIGIN } from './site.mjs';
import { writeText } from './write-guard.mjs';

const BASE = SITE_URL;
/* The mirror serves this repository's root at https://apdullah111.github.io/nursegulf, so its sitemap
   URLs are this origin plus the same paths. Written here rather than in scripts/site.mjs on purpose:
   that file is the one place the CANONICAL address lives and it is pinned in mirror-copies.json, while
   this is a second host that exists only to be crawled. */
const MIRROR_ORIGIN = 'https://apdullah111.github.io/nursegulf';

const today = new Date().toISOString().slice(0, 10);
const all = SITEMAP_ROUTES;
const locs = all.map((r) => {
  /* A route may name its public address separately from the file it writes: the drug library writes
     drugs/<slug>.html and Cloudflare 308s that to drugs/<slug>, so the loc is the extensionless one
     and the file path is only what the link checker looks for. Everything else gets a trailing
     slash, because those are directories with an index.html. */
  const target = r.loc || r.path;
  /* A route that names its own public address states it exactly: the drug loc is
     drugs/<slug> with no trailing slash, because a slash there is another redirect. */
  const suffix = r.loc || !target || target.endsWith('.html') ? '' : '/';
  return target ? `${BASE}${target}${suffix}` : BASE;
});

/* One body builder, two origins: the mirror file is the canonical one with the origin swapped and no
   other character changed, which is what makes "the two cannot drift" true by construction rather than
   by a check. */
const urlset = (origin) => {
  const body = all.map((r, i) => {
    const loc = locs[i].replace(SITE_ORIGIN, origin);
    return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
};

fs.mkdirSync('public', { recursive: true });
writeText('public/sitemap.xml', urlset(SITE_ORIGIN));
writeText('public/sitemap-github.xml', urlset(MIRROR_ORIGIN));
writeText('public/robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${BASE}sitemap.xml\n`);

/* The exclusions are an OUTPUT, not a private decision. The served-tree audit runs on the deployed
   tree, which has no scripts/ and cannot read routes.mjs, so on 26 December it judged every unlisted
   page a fault and named eleven pages that each have a written reason in routes.mjs. Writing the list
   beside the sitemap lets that audit read the repository's answer instead of inventing its own. */
writeText('public/sitemap-excluded.json', JSON.stringify(
  Object.entries(EXCLUDED_FROM_SITEMAP).map(([path, reason]) => ({ path, reason })), null, 1) + '\n');console.log(`sitemap: ${all.length} url(s) written from scripts/routes.mjs, and sitemap-github.xml with the same ${all.length} on ${MIRROR_ORIGIN}`);
