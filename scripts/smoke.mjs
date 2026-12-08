#!/usr/bin/env node
/* Smoke the BUILT site, not the source. A build that prerenders cleanly says nothing
   about whether the page runs, and today two commits shipped a dead route with a green
   build: a TDZ throw in the practice loader, and an auth module that would not parse.
   This catches the cheap version of both - a route that 404s, a page that quietly fell
   back to the home title, a shell with no heading - in seconds, on every push.

   The route list is scripts/smoke-routes.txt, maintained by hand, NOT read from dist.
   It fails in both directions: a route in the list that the build did not produce, and
   a route the build produced that nobody added to the list. Either way the run goes red,
   because a check that only tests what happens to be there tests nothing. */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const DIST = process.argv[2] || 'dist';
const BASE = '/nursegulf';
const MIN_ROUTES = 40;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };

/* A line is either "/path" for a page the build prerenders in full, or "js /path" for
   an app shell: the shell carries the route's own title and canonical but its content is
   rendered by the entry chunk, so an h1 assertion there would be permanently red and a
   check nobody can make green is a check nobody reads. Shells are held to 200, their own
   title, and a reference to the entry chunk, which is what fails if the build stops
   emitting one. */
const entries = readFileSync(new URL('./smoke-routes.txt', import.meta.url), 'utf8')
  .split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
const routes = entries.map(l => ({ shell: l.startsWith('js '), path: l.replace(/^js\s+/, '') }));

const fail = [];
if (routes.length < MIN_ROUTES) fail.push(`route list has ${routes.length} entries, below the ${MIN_ROUTES} floor: this check would pass by testing nothing`);

/* every built page must be in the list */
const built = [];
(function walk(dir, prefix) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, `${prefix}/${name}`);
    else if (name === 'index.html') built.push(prefix === '' ? '/' : prefix);
  }
})(DIST, '');
const norm = r => r.replace(/\/+$/, '') || '/';
for (const b of built) if (!routes.some(r => norm(r.path) === norm(b))) fail.push(`built page ${b} is not in scripts/smoke-routes.txt: add it, or the check stops covering it`);

const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (!p.startsWith(BASE)) { res.writeHead(404); res.end('outside base'); return; }
  p = p.slice(BASE.length) || '/';
  let file = join(DIST, p);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { res.writeHead(404, { 'content-type': 'text/html' }); res.end(readFileOr('404.html', '<h1>404</h1>')); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
function readFileOr(f, d) { try { return readFileSync(join(DIST, f), 'utf8'); } catch { return d; } }

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const homeTitle = await titleOf('/');
let ok = 0;
for (const { path: route, shell } of routes) {
  const res = await fetch(`http://127.0.0.1:${port}${BASE}${route}`);
  const html = await res.text();
  const title = (html.match(/<title>([^<]*)<\/title>/) || [, ''])[1].trim();
  const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [, ''])[1].replace(/<[^>]*>/g, '').trim();
  const problems = [];
  if (res.status !== 200) problems.push(`status ${res.status}`);
  if (!title) problems.push('no title');
  if (route !== '/' && title && title === homeTitle) problems.push('title is the home title');
  if (shell) { if (!/assets\/index-[A-Za-z0-9_-]+\.js/.test(html)) problems.push('shell does not reference the entry chunk'); }
  else if (!h1) problems.push('no h1 in the prerendered html');
  if (problems.length) fail.push(`${route}: ${problems.join(', ')}`); else ok++;
}
async function titleOf(route) {
  const html = await (await fetch(`http://127.0.0.1:${port}${BASE}${route}`)).text();
  return ((html.match(/<title>([^<]*)<\/title>/) || [, ''])[1] || '').trim();
}
/* A search-engine verification file is the property's proof: if a build ever drops it the
   property quietly un-verifies, so the same pass that walks the routes checks the file and its
   exact body, not only its name. */
{
  const name = 'google85fec6de9fe1ed19.html';
  const want = 'google-site-verification: google85fec6de9fe1ed19.html';
  const res = await fetch(`http://127.0.0.1:${port}${BASE}${name}`);
  const body = await res.text();
  if (res.status !== 200 || body !== want) fail.push(`${name}: status ${res.status}${body === want ? '' : ', body differs'}`);
  else ok++;
}
server.close();
console.log(`smoke: ${ok}/${routes.length} routes clean, ${built.length} built pages, ${fail.length} problem(s)`);
for (const f of fail) console.log(`  FAIL ${f}`);
process.exit(fail.length ? 1 : 0);
