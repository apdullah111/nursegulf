/**
 * Writes one HTML file per prerendered route into dist, plus dist/404.html.
 *
 * Runs after the client build, which produced dist/index.html and the hashed assets. Nothing here
 * is interactive: no prompt, no environment assumption beyond the repo itself, so an unattended
 * nightly job can run it.
 */
import fs from 'fs';
import path from 'path';
import { ROUTES } from './routes.mjs';

const BASE = '/nursegulf/'; // the one string that changes with a custom domain (see vite.config.ts)
const DIST = 'dist';
/* The bank's counts travel inside the page: the landing then paints on the first frame instead of
   waiting for a fetch. Same JSON file the app would have asked for, copied at build time. */
const summaryPath = path.join(DIST, 'bank', 'index.json');
const summaryTag = fs.existsSync(summaryPath)
  ? `<script type="application/json" id="ng-bank-summary">${fs.readFileSync(summaryPath, 'utf8').replace(/</g, '\\u003c')}</script>`
  : '';
const shell = fs
  .readFileSync(path.join(DIST, 'index.html'), 'utf8')
  .replace('</body>', `${summaryTag}</body>`);

const mod = await import('../dist-ssr/prerender.mjs');
const summary = fs.existsSync(path.join(DIST, 'bank', 'index.json'))
  ? JSON.parse(fs.readFileSync(path.join(DIST, 'bank', 'index.json'), 'utf8'))
  : null;
const { renderRoute, PRERENDER_ROUTES, APP_PATHS } = mod;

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

// the titles live in src/meta.ts, but that module is not part of the SSR bundle's exports here;
// keep the small table in one place by reading it out of the client bundle is worse than a copy,
// so the copy is checked: the prerenderer fails loudly if a route has no entry.
const META = JSON.parse(fs.readFileSync(path.join('scripts', 'route-meta.json'), 'utf8'));

let written = 0;
for (const { id, path: rel } of PRERENDER_ROUTES) {
  const body = renderRoute(id, summary);
  if (!body) throw new Error(`prerender: no markup for route ${id}`);
  const meta = META[id];
  if (!meta) throw new Error(`prerender: no title for route ${id} in scripts/route-meta.json`);

  const canonical = rel ? `${BASE}${rel}/` : BASE;
  let html = shell
    .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(meta.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(meta.desc)}" />`);

  if (!html.includes('rel="canonical"')) {
    html = html.replace('</head>', `  <link rel="canonical" href="${canonical}" />\n</head>`);
  }

  /* Structured data, written at build time so it exists without JavaScript. Only the two types
     whose required fields this site can actually fill: a WebSite and Organization for the landing,
     a BreadcrumbList for the pathway pages. Article/TechArticle is deliberately absent: Google
     requires an image and an author for that rich result and this site has neither, and shipping a
     type whose required fields are missing would be worse than shipping none. */
  const graph = rel === ''
    ? [
        { '@type': 'WebSite', name: 'NurseGulf', url: BASE, inLanguage: 'en' },
        { '@type': 'Organization', name: 'NurseGulf', url: BASE, logo: `${BASE}favicon.svg` },
      ]
    : [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: BASE },
            { '@type': 'ListItem', position: 2, name: 'Pathways', item: `${BASE}pathways/` },
            { '@type': 'ListItem', position: 3, name: meta.title.replace(/ · NurseGulf$/, ''), item: canonical },
          ],
        },
      ];
  const jsonld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  html = html.replace('</head>', `  <script type="application/ld+json">${jsonld}</script>\n</head>`);

  const dir = path.join(DIST, rel || '.');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  written++;
}

/* The routes the app renders on the client get the shell as their own index.html. Without these a
   reload, a bookmark, a shared link or a home-screen icon is a 404: the page works when you click
   into it and fails the moment you come back to it. */
let appPages = 0;
for (const rel of APP_PATHS || []) {
  const dir = path.join(DIST, rel);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), shell);
  appPages++;
}

// GitHub Pages serves 404.html for a path with no file. It has to be the app shell, or a deep
// link that arrives before the prerendered files exist would show Pages' own 404.
fs.writeFileSync(path.join(DIST, '404.html'), shell);

console.log(`prerender: ${written} page(s) written, ${appPages} app route page(s), 404.html copied`);
