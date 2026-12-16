#!/usr/bin/env node
/* Smoke the BUILT site, not the source. A build that prerenders cleanly says nothing
   about whether the page runs, and today two commits shipped a dead route with a green
   build: a TDZ throw in the practice loader, and an auth module that would not parse.
   This catches the cheap version of both - a route that 404s, a page that quietly fell
   back to the home title, a shell with no heading - in seconds, on every push.

   The route set is read from dist: every page the build produced is checked, so a new route
   cannot ship uncovered and nobody has to remember to add it. scripts/smoke-routes.txt is now
   only the exceptions - pages whose content is rendered by the entry chunk on load rather than at
   build time - and every line there carries its reason. An exception the build no longer writes
   fails the run, so the file cannot rot. */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const DIST = process.argv[2] || 'dist';
const BASE = '/nursegulf';
const MIN_ROUTES = 40;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };

/* One line per exception: "/path/   # why this page is allowed to have no heading of its own".
   The reason is required - a bare path is a page somebody muted without saying why. */
const exceptions = new Map();
for (const line of readFileSync(new URL('./smoke-routes.txt', import.meta.url), 'utf8').split('\n')) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const m = t.match(/^(\S+)\s+#\s*(.+)$/);
  if (!m) { throw new Error('smoke-routes.txt: every exception needs a reason after #: ' + t); }
  exceptions.set(norm(m[1]), m[2].trim());
}
function norm(r) { return (r.replace(/\/+$/, '') || '/'); }

/* every built page is checked; the exceptions change what it is held to, never whether it is
   checked at all */
const built = [];
(function walk(dir, prefix) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, `${prefix}/${name}`);
    else if (name === 'index.html') built.push(norm(prefix === '' ? '/' : prefix));
  }
})(DIST, '');
built.sort();
const routes = built.map((path) => ({ path, shell: exceptions.has(path) }));

const fail = [];
if (routes.length < MIN_ROUTES) fail.push(`the build produced ${routes.length} pages, below the ${MIN_ROUTES} floor: this check would pass by testing nothing`);
for (const [p, why] of exceptions) if (!built.includes(p)) fail.push(`${p} is an exception in scripts/smoke-routes.txt but the build did not produce it: remove the line, or the check stops covering it (reason on file: ${why})`);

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
if (fail.length) process.exit(1);
// A DOM proof in real Chrome, with a disposable exam fixture rather than a production account.
await import('./snle-dialog-test.mjs');
