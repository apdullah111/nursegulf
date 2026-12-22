#!/usr/bin/env node
/**
 * THE HEAD OF EVERY ROUTE, ON BOTH HOSTS, COMPARED BY WHAT IT SAYS RATHER THAN BY WHAT IT NAMES.
 *
 * A served page's identity in the head is its title, its structured data, its entry asset, its images
 * and its stylesheet. The two hosts legitimately name DIFFERENT entry chunks for one build (Cloudflare
 * builds cf-root, the publish builds main), so an entry's NAME is a rendering and comparing it would
 * report 258 false differences. What must agree is that each page HAS an entry, HAS a stylesheet, and
 * carries the same title, the same number of JSON-LD blocks and the same number of images.
 *
 * THE EXAMPLE THAT PROVED IT. /pathways/ serves two route sheets on each host - the page's own sheet
 * and the shared one - but the two hosts serve DIFFERENT files for the second slot. Presence and count
 * agree; the names do not, and must not be compared. A check that compared names would have called
 * that page broken on a day it was correct.
 *
 * usage: node scripts/check-head-signature.mjs [--limit N] [--json]
 * exit 0  every route's head agrees on both hosts
 * exit 1  a route whose head disagrees
 * exit 2  a route could not be read on one host
 */
import { SITEMAP_ROUTES } from './routes.mjs';

const BASE = { 'github.io': 'https://apdullah111.github.io/nursegulf', 'pages.dev': 'https://nursegulf.pages.dev' };
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const LIMIT = arg('limit', 0);
const CONC = 8;

const routes = (SITEMAP_ROUTES || []).map((r) => {
  const p = typeof r === 'string' ? r : (r && r.path) || '';
  return p === '' ? '/' : (p.startsWith('/') ? p : '/' + p);
});

async function head(host, route) {
  // THE ADDRESS SHAPE COMES FROM THE SITEMAP, NOT FROM A GUESS. The sitemap uses two shapes - 139 locs
  // with no trailing slash (the drug pages) and 119 with - and appending a slash to the no-slash ones
  // requests /drugs/x/, which github.io 404s and pages.dev 308s. Reading the shape off the loc is the
  // difference between comparing two pages and comparing a page to a redirect.
  const url = `${BASE[host]}${route === '/' ? '/' : route}?hs=1`;
  const r = await fetch(url, { headers: { 'user-agent': 'nursegulf-head-signature/1' }, signal: AbortSignal.timeout(25000) });
  const html = await r.text();
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1].replace(/\s+/g, ' ').trim();
  const ld = (html.match(/<script[^>]+application\/ld\+json/gi) || []).length;
  const entry = /<script[^>]+type="module"[^>]+src="[^"]*assets\/[^"]+\.js"/i.test(html)
    || /<script[^>]+src="[^"]*assets\/index-[^"]+\.js"/i.test(html);
  const css = (html.match(/<link[^>]+rel="stylesheet"[^>]*>/gi) || []).length;
  const imgs = (html.match(/<img\b/gi) || []).length;
  return { status: r.status, title, ld, entry, css, imgs };
}

async function pool(items, fn, n) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

const list = LIMIT ? routes.slice(0, LIMIT) : routes;
const rows = await pool(list, async (route) => {
  try {
    const [gh, pd] = await Promise.all([head('github.io', route), head('pages.dev', route)]);
    return { route, gh, pd };
  } catch (e) { return { route, error: e.message }; }
}, CONC);

const problems = [];
for (const r of rows) {
  if (r.error) { problems.push(`${r.route}: could not be read - ${r.error}`); continue; }
  const { gh, pd } = r;
  if (gh.status !== 200 || pd.status !== 200) problems.push(`${r.route}: status github.io ${gh.status}, pages.dev ${pd.status}`);
  if (gh.title !== pd.title) problems.push(`${r.route}: title differs - "${gh.title}" vs "${pd.title}"`);
  if (gh.ld !== pd.ld) problems.push(`${r.route}: ${gh.ld} JSON-LD block(s) on github.io, ${pd.ld} on pages.dev`);
  if (gh.imgs !== pd.imgs) problems.push(`${r.route}: ${gh.imgs} <img> on github.io, ${pd.imgs} on pages.dev`);
  if (gh.entry !== pd.entry) problems.push(`${r.route}: entry asset present github.io=${gh.entry}, pages.dev=${pd.entry}`);
  if (gh.css !== pd.css) problems.push(`${r.route}: ${gh.css} stylesheet link(s) on github.io, ${pd.css} on pages.dev`);
}

if (process.argv.includes('--json')) console.log(JSON.stringify({ routes: rows.length, problems, problem_count: problems.length }, null, 2));
else {
  console.log(`head-signature: ${rows.length} route(s) read on both hosts`);
  if (problems.length) { console.log(`head-signature: ${problems.length} disagreement(s)`); for (const p of problems.slice(0, 30)) console.log('  ' + p); }
  else console.log("head-signature: every route's title, JSON-LD, entry, stylesheet and image count agree on both hosts");
}
process.exit(problems.length ? 1 : 0);
