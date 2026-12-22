#!/usr/bin/env node
/* Every internal link in the built site must resolve to a file the build emitted.
 *
 * The fault this exists for: the drug library was committed at the repo root in drugs/, no build
 * step copied it into the site, and nothing noticed - the site linked to pages that had never been
 * built and two commits described a library that was not there. A section can go missing that way
 * for documents, books or the interview bank just as easily, and the only way to catch it is to
 * read the built pages and follow their links.
 *
 * Usage: node scripts/check-internal-links.mjs [distDir]
 * Exit 0 when every internal link resolves, 1 with the first broken links named by source page.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2] || 'dist';
const BASE = '/nursegulf'; // vite base; absolute links carry it, and it is not a directory on disk
const ATTR = /\b(?:href|src)\s*=\s*"([^"]+)"/g;
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

/* A file the build never emits because something else owns it on main: the forms watcher writes
   forms/manifest.json straight into the deploy tree, so the page that links to it resolves on
   the site and can never resolve in dist. Declared here rather than skipped by pattern, so a
   second one has to be named with its reason instead of quietly matching. */
const SERVER_ONLY = new Map([
  // forms/manifest.json was here until 22 December: an allowance for a file the page linked to and
  // the build never emitted. The page no longer links to it and the file is published nowhere, so
  // the allowance named something that exists in no tree - a record that would one day be read as a
  // fact. An allowance earns its line by describing a link that exists.
]);

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};

const exists = (target) => {
  if (fs.existsSync(target) && fs.statSync(target).isFile()) return true;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) return fs.existsSync(path.join(target, 'index.html'));
  return false;
};

if (!fs.existsSync(DIST)) {
  console.error(`internal-links: ${DIST} does not exist - nothing to check`);
  process.exit(1);
}

const pages = walk(DIST);
const inbound = new Map(pages.map((p) => [path.relative(DIST, p).split(path.sep).join('/'), 0]));
const broken = [];
let followed = 0;

for (const page of pages) {
  const rel = path.relative(DIST, page);
  const dir = path.dirname(page);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(ATTR)) {
    const raw = m[1].trim();
    if (!raw || EXTERNAL.test(raw)) continue;
    const clean = raw.split('#')[0].split('?')[0];
    if (!clean) continue; // pure fragment or query on the same page
    let target;
    if (clean.startsWith('/')) {
      const stripped = clean.startsWith(BASE + '/') ? clean.slice(BASE.length + 1)
        : clean === BASE || clean === BASE + '/' ? '' : clean.replace(/^\//, '');
      target = path.join(DIST, stripped);
    } else {
      target = path.resolve(dir, clean);
    }
    if (SERVER_ONLY.has(path.relative(DIST, target).split(path.sep).join('/'))) continue;
    followed += 1;
    if (!exists(target)) {
      /* Cloudflare serves a flat X.html at the extensionless address X and 308s the .html away, so an
         internal link to /privacy is served by privacy.html. Without this the checker called 213
         footer links broken the moment the privacy link stopped naming the .html - the same clean-URL
         mapping the served-tree audit and the sitemap needed. */
      const flat = target + '.html';
      if (exists(flat)) target = flat;
      else { broken.push({ page: rel, link: raw, looked: path.relative(DIST, target) || '.' }); continue; }
    }
    const file = fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target;
    const key = path.relative(DIST, file).split(path.sep).join('/');
    if (inbound.has(key)) inbound.set(key, inbound.get(key) + 1);
  }
}

/* A page nothing links to is published but unreachable: the drug library went live exactly that way,
   every page built and no way to arrive at one. Reported rather than failed, because a page can be
   unlinked for a day while its navigation entry is still being written. */
const orphans = [...inbound]
  .filter(([k, n]) => n === 0 && k !== 'index.html' && k !== '404.html')
  .map(([k]) => k)
  .sort();

if (broken.length) {
  console.error(`internal-links: FAILED - ${broken.length} internal link(s) do not resolve, out of ${followed} followed across ${pages.length} page(s)`);
  for (const b of broken.slice(0, 20)) console.error(`  ${b.page}: ${b.link}  ->  ${b.looked} (not emitted)`);
  if (broken.length > 20) console.error(`  ... and ${broken.length - 20} more`);
  process.exit(1);
}
console.log(`internal-links: ${followed} internal link(s) across ${pages.length} page(s), every one resolves to a file the build emitted`);
if (orphans.length) {
  console.log(`internal-links: ${orphans.length} page(s) that no page links to (published but unreachable):`);
  for (const o of orphans.slice(0, 12)) console.log(`  ${o}`);
  if (orphans.length > 12) console.log(`  ... and ${orphans.length - 12} more`);
}
