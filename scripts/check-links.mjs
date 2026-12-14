#!/usr/bin/env node
/* Every link the app can produce has a page behind it.

   The instance that started this: /practice/all/ is linked from "Answer your first ten" on
   /progress/ and "Start practising" on /mistakes/, and it 404s on the host. It renders in-session,
   so every manual test passes; a reload, a bookmark or a shared link dies. The build has no file
   for it, and nothing compared the two lists.

   So this compares them. The targets are:
     * every route the router knows, from scripts/routes.mjs - both the app-route lists and
       SITEMAP_ROUTES, which are not the same list;
     * every URL the served sitemap advertises, read from the sitemap itself rather than from the
       list that writes it, because on 8 December SITEMAP_ROUTES held 54 urls while the app-route
       lists held 31, and the 23 published pages in the difference were never asked for;
     * every internal href in the served HTML, found by crawling the pages, which is how a route
       added in code and forgotten in prerender gets caught.

   Two failure modes, both hard:
     * the path has no page at all (a 404, or no file in the tree);
     * the path answers 200 with the 404 document. Hosts that rewrite unknown paths to the app
       shell do this, and a status code alone cannot tell it from a real page. The 404 document is
       read once and compared by body, so a 200 that is the fallback is named as what it is.

   Usage:
     node scripts/check-links.mjs --dir /path/to/served-tree
     node scripts/check-links.mjs --live
     node scripts/check-links.mjs --live https://apdullah111.github.io/nursegulf/
     node scripts/check-links.mjs --live --crawl-only

   --crawl-only is the canary: it seeds nothing from scripts/routes.mjs and walks the served site
   from the root, following every internal href it finds. A route list checked against a route list
   is how /interview/general/ stayed invisible - both lists were filtered the same wrong way and
   agreed with each other. This mode has one side only, the pages the host actually serves, so the
   thing it compares against is the site itself rather than our description of it.

   The served tree is what the deploy verifier already audits with scripts/audit-served.mjs; this
   reads the same tree the same way rather than a second time through a different lens. */
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ROUTES, APP_ROUTES_WITH_BLOCKS, EXTRA_ROUTES, SITEMAP_ROUTES } from './routes.mjs';

const args = process.argv.slice(2);
const dirAt = args.indexOf('--dir');
const liveAt = args.indexOf('--live');
const DIR = dirAt >= 0 ? args[dirAt + 1] : null;
const LIVE = liveAt >= 0 ? (args[liveAt + 1] && !args[liveAt + 1].startsWith('--') ? args[liveAt + 1] : 'https://apdullah111.github.io/nursegulf/') : null;
const CRAWL_ONLY = args.includes('--crawl-only');

/* A stray value is a mistake, not a decoration. `--live --crawl-only <url>` reads as "check that
   host" and actually checks the default one, because the value after --live is --crawl-only. That
   is how two per-host runs in a row turned out to be the same host twice, so an argument nobody
   consumes is refused rather than ignored. */
const consumed = new Set([dirAt, dirAt + 1, liveAt, liveAt + 1].filter((i) => i >= 0));
const stray = args.filter((a, i) => !consumed.has(i) && !a.startsWith('--'));
if (stray.length) {
  console.error(`check-links: refusing to run - ${stray.map((a) => JSON.stringify(a)).join(', ')} is not an argument this check consumes.`);
  console.error(`  the base is the value directly after --live, so the order is: --live <baseUrl> --crawl-only`);
  process.exit(2);
}
/* The base is the host's own path, not a constant. pages.dev serves at the root while github.io
   serves under /nursegulf/, so a hardcoded prefix made every path on the other host a 404 that the
   check reported as a dead link on the site rather than as a wrong prefix in the check. */
const BASE = DIR ? '/nursegulf/' : (() => {
  const p = new URL(LIVE).pathname;
  return p.endsWith('/') ? p : p + '/';
})();
const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..';

/* A link check is a claim about a moment. Without the moment in its own output it reads as a claim
   about now, and a reader cannot tell a run that found the site healthy from a run that found it
   broken an hour before somebody fixed it. So every run prints when it ran, and what it ran
   against: the tree for a build, and for the host the identity of the bytes the host actually
   served, which is the only thing the live mode can honestly name. */
const startedAt = new Date();
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);

if (!DIR && !LIVE) {
  console.error('check-links: pass --dir <served tree> or --live [baseUrl]');
  process.exit(2);
}
if (DIR && !existsSync(DIR)) {
  console.error(`check-links: no such directory ${DIR}`);
  process.exit(2);
}

const hard = [];
const soft = [];
const hardFail = (what, detail) => hard.push({ what, detail });
const softNote = (what, detail) => soft.push({ what, detail });
/* Declared here, above the first call that uses them. They used to sit beside fetchText further
   down, and the crawl's own seed fetch runs before that point, so the default parameter read a const
   in its temporal dead zone: the sitemap step threw, the throw was recorded as a soft note, and the
   run printed "sitemap unreadable ... the walk started from the root only" and exited 0. A crawl
   that cannot widen has to say so and fail, not narrow itself and call it clean. */
/* What a reader's browser sends. Several hosts the citation work added answer a plain client with
   403 and a browser with 200, and a link that works for a reader is not a dead link. */
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0.0.0 Safari/537.36';
const PLAIN_UA = 'nursegulf-link-check/1.0 (+https://apdullah111.github.io/nursegulf/)';

/* Things the check could not see. Not warnings: a run that could not read the sitemap is not
   evidence that the site is healthy, and it must not print a green tick. */
const blind = [];
const blindSpot = (what, detail) => blind.push({ what, detail });
/* Hosts that answer a browser and a plain client with the same refusal are blocked, not dead: the
   link works for a reader, and calling it a dead link trains everyone to ignore the check. They are
   printed in the summary so a wall of them stays visible instead of hiding behind a green tick. */
const blocked = [];

const treeIdentity = () => {
  const git = (...a) => {
    try { return execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch { return ''; }
  };
  const hash = git('rev-parse', '--short', 'HEAD');
  if (!hash) return 'not a git tree';
  return `${git('rev-parse', '--abbrev-ref', 'HEAD')} @ ${hash}${git('status', '--porcelain', '--untracked-files=no') ? ', dirty' : ', clean'}`;
};

/* ---------------------------------------------------------------- the targets */

/* A route list entry becomes the path it is served at. '' is the landing page. */
/* A path that names a file keeps its name: the drug library writes drugs/<slug>.html, and a
   trailing slash asks the tree for a directory it never writes. Same rule as scripts/sitemap.mjs. */
const routePath = (p) => (p ? BASE + p + (p.endsWith('.html') ? '' : '/') : BASE);

const targets = new Map(); // path -> where it came from
const add = (path, from) => {
  if (!targets.has(path)) targets.set(path, from);
};
if (CRAWL_ONLY) {
  /* Nothing from the route list in the repo. The seeds are read from the host at the moment the
     check runs: the served root, and every URL the served sitemap advertises. From there the walk
     follows only hrefs that pages actually carry, which is how a page the sitemap never mentions
     (the way /interview/general/ was never mentioned) still gets found and asked for. */
  add(BASE, 'the served root');
  if (LIVE) {
    try {
      const sm = await fetchText(new URL('sitemap.xml', LIVE).href);
      if (sm.status === 200) {
        for (const m of sm.body.matchAll(/<loc>([^<]+)<\/loc>/g)) {
          const u = new URL(m[1].trim());
          /* The sitemap advertises the site's own origin, which on github.io is pages.dev - so its
             paths are root-relative to that origin and not to this host's base path. Comparing them
             against BASE found nothing on github.io and the widening silently did not happen. The
             path is mapped onto the host being checked instead. */
          const path = u.pathname.startsWith(BASE) ? u.pathname : BASE + u.pathname.replace(/^\//, '');
          add(path, 'the served sitemap');
        }
      } else {
        blindSpot('sitemap not served', `sitemap.xml answered ${sm.status}; the walk started from the root only`);
      }
    } catch (e) {
      blindSpot('sitemap unreadable', `${e.message}; the walk started from the root only`);
    }
  }
} else {
  for (const r of [...ROUTES, ...APP_ROUTES_WITH_BLOCKS, ...EXTRA_ROUTES]) add(routePath(r.path), 'routes.mjs');
  /* The sitemap's own list, which is the one a crawler and a reader follow. Checking the app routes
     and calling it "every route" is how 23 published pages went unasked. */
  for (const r of SITEMAP_ROUTES) add(routePath(r.path), 'routes.mjs (sitemap list)');
}

/* The smallest page the canary saw, by visible text. A page that answers 200 and carries nothing
   is the other half of a link that dies: the guard on the build asks the same question of dist. */
let smallest = { chars: Infinity, path: null };
const textChars = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim().length;

/* Every internal href in the served HTML. Same-origin absolute links, root-relative links and
   plain relative ones; anything with a scheme, a mailto, a tel or a fragment is somebody else's. */
const INTERNAL = (html, pagePath = BASE) => {
  const out = new Set();
  /* Resolve each href the way a reader's browser resolves it, against the page that carries it.
     A plain relative href used to be read as if it started at the host root, so drugs/index.html's
     href="ticagrelor.html" was checked as /nursegulf/ticagrelor.html and every one of the drug
     pages was reported dead on every push from the day the library shipped. */
  const pageUrl = new URL(pagePath, 'https://internal.invalid');
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const raw = m[1].trim();
    if (!raw || raw.startsWith('#') || /^(mailto:|tel:|javascript:|data:)/i.test(raw)) continue;
    let u;
    try { u = new URL(raw, pageUrl); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    /* Same origin, not just a path that happens to start with the base. The base is '/' on
       pages.dev, so every external link's pathname passed that test and was checked as if it were
       a page here: eleven "dead links" on that host were other people's URLs. On github.io the
       same links were dropped for the opposite wrong reason, because their paths do not begin
       with /nursegulf/. Neither host was asking the question that matters. */
    if (LIVE && u.origin !== new URL(LIVE).origin) continue;
    let href = u.pathname;
    if (!href.startsWith(BASE)) continue;
    href = href.slice(BASE.length);
    if (!/\/$/.test(href) && !/\.html?$/.test(href)) continue; // an asset, which audit-served owns
    const clean = href.split('#')[0].split('?')[0];
    if (!clean || clean === '404.html') continue;
    out.add(clean === '' ? BASE : BASE + clean);
  }
  return out;
};

/* ------------------------------------------------------------------- fetching */

const normalise = (html) => html.replace(/\s+/g, ' ').trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* One retry, and only for the things that mean "ask again" rather than "this is the answer": a
   network error, a 5xx, or a 429. A 404 on an internal link is the host telling us the page is not
   there, so it fails on the first attempt. This is what lets the check block a build without a
   Pages hiccup turning into a red run somebody learns to ignore. */

async function fetchText(url, attempt = 1, ua = BROWSER_UA) {
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'cache-control': 'no-cache', 'user-agent': ua } });
    if ((res.status >= 500 || res.status === 429) && attempt === 1) {
      await sleep(2000);
      return fetchText(url, 2);
    }
    const body = await res.text();
    return {
      status: res.status,
      body,
      lastModified: res.headers.get('last-modified'),
      etag: res.headers.get('etag'),
    };
  } catch (e) {
    if (attempt === 1) {
      await sleep(2000);
      return fetchText(url, 2);
    }
    throw e;
  }
}

let notFoundBody = null; // the served 404 document, so a 200 that is really the fallback is named

if (DIR) {
  const p = join(DIR, '404.html');
  if (existsSync(p)) notFoundBody = normalise(readFileSync(p, 'utf8'));
} else {
  try {
    const r = await fetchText(new URL('404.html', LIVE).href);
    if (r.status === 200) notFoundBody = normalise(r.body);
  } catch { /* no 404 document to compare against; the status check still runs */ }
}

/* What the site publishes, as opposed to what we think it publishes. Read from the sitemap artefact
   itself: a URL it names is a URL a reader can reach, so it is asked for here whatever routes.mjs
   says. A sitemap URL the route lists do not know is reported, because that is the drift this check
   exists to catch, and it is checked rather than skipped either way. */
try {
  const xml = DIR
    ? (existsSync(join(DIR, 'sitemap.xml')) ? readFileSync(join(DIR, 'sitemap.xml'), 'utf8') : '')
    : (await fetchText(new URL('sitemap.xml', LIVE).href)).body;
  let listed = 0;
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    let path;
    try { path = new URL(m[1].trim()).pathname; } catch { continue; }
    /* Mapped onto the host being checked rather than compared against its base path: the sitemap
       advertises the site's own origin, which on github.io is pages.dev, so its paths are relative
       to that origin's root. Comparing them to BASE found none and the widening did not happen. */
    path = path.startsWith(BASE) ? path : BASE + path.replace(/^\//, '');
    listed += 1;
    if (!targets.has(path)) {
      add(path, 'the served sitemap, which routes.mjs does not list');
      softNote('in the sitemap but not in routes.mjs', path);
    }
  }
  if (!listed) blindSpot('no sitemap', 'sitemap.xml carried no url under the base path, so it could not widen the targets');
} catch (e) {
  blindSpot('sitemap unreadable', `${e.message}; the targets are the route lists only`);
}

/* A publish lands in two phases, assets then pages, so for a few seconds a path can answer 404
   while its own deployment is still arriving. The canary runs from CI on every push, which is
   exactly when that happens: on 9 December it failed one path, and the identical run passed ninety
   seconds later. So a path that is not there gets one more ask after a wait before it is called a
   broken link. Nothing else is retried, the wait is bounded, and the second answer is the one that
   counts - a page that is really gone answers 404 twice and still fails the build. */
const DEPLOY_GRACE_MS = 8000;

const seen = new Set();
async function checkLive(path) {
  const url = new URL(path, LIVE).href;
  if (seen.has(url)) return;
  seen.add(url);
  let r = await ask(url, false);
  if (r === null) return;
  if (r.status === 404 || r.status === 410) {
    hardFail('link has no page', `${url}: status ${r.status} (linked from ${targets.get(path)})`);
    return;
  }
  if (r.status === 403 || r.status === 429) {
    /* Refused to a browser. Ask again as a plain client before calling it anything: a host that
       refuses both is blocking bots, which is not the same fact as a page that does not exist. */
    let plain = null;
    try { plain = await fetchText(url, 1, PLAIN_UA); } catch { plain = null; }
    if (plain && plain.status === 200) {
      r = plain;
    } else {
      blocked.push({ url, status: r.status, plain: plain ? plain.status : 'no answer' });
      return;
    }
  }
  if (r.status !== 200) {
    hardFail('link does not answer 200', `${url}: status ${r.status}`);
    return;
  }
  if (notFoundBody && normalise(r.body) === notFoundBody) {
    hardFail('link answers 200 with the 404 page', `${url}: the body is the served 404 document, so a reload or a shared link lands on nothing (linked from ${targets.get(path)})`);
    return;
  }
  const chars = textChars(r.body);
  if (chars < smallest.chars) smallest = { chars, path };
  for (const found of INTERNAL(r.body, path)) {
    if (!targets.has(found)) add(found, url);
  }
}

/* One fetch, with a single second ask when the answer is "not here" - the shape a deploy in
   flight leaves behind. A network error and a 5xx keep their own retry inside fetchText. */
async function ask(url, retried) {
  let r;
  try {
    r = await fetchText(url);
  } catch (e) {
    hardFail('link unreachable', `${url}: ${e.message}`);
    return null;
  }
  const absent = r.status === 404 || r.status === 410
    || (r.status === 200 && notFoundBody && normalise(r.body) === notFoundBody);
  if (absent && !retried) {
    console.log(`  grace: ${url} answered ${r.status}${r.status === 200 ? ' with the 404 page' : ''} - asking once more in ${DEPLOY_GRACE_MS / 1000}s, in case a deploy is still landing`);
    await sleep(DEPLOY_GRACE_MS);
    return ask(url, true);
  }
  return r;
}

function fileFor(dir, path) {
  const rel = path === BASE ? '' : path.slice(BASE.length);
  const abs = join(dir, rel);
  if (rel === '' || rel.endsWith('/')) return join(abs, 'index.html');
  return abs;
}

function checkDir(path) {
  const file = fileFor(DIR, path);
  if (!existsSync(file)) {
    hardFail('link has no file', `${path} (linked from ${targets.get(path)}): no ${file}`);
    return;
  }
  if (notFoundBody && normalise(readFileSync(file, 'utf8')) === notFoundBody) {
    hardFail('page is the 404 document', `${path}: identical to 404.html, so the link lands on nothing`);
    return;
  }
  for (const found of INTERNAL(readFileSync(file, 'utf8'), path)) {
    if (!targets.has(found)) add(found, path);
  }
}

/* ---------------------------------------------------------------- the crawl
   Breadth-first over the target set, because crawling a page adds targets. Bounded, so a page
   that links to itself forever cannot turn this into a loop. */
const MAX = 400;
const queue = [...targets.keys()];
const done = new Set();
while (queue.length && done.size < MAX) {
  const path = queue.shift();
  if (done.has(path)) continue;
  done.add(path);
  const before = targets.size;
  if (DIR) checkDir(path);
  else await checkLive(path);
  if (targets.size > before) {
    for (const p of targets.keys()) if (!done.has(p) && !queue.includes(p)) queue.push(p);
  }
}

/* ------------------------------------------------------- what this run ran against
   The tree identity below is the local checkout, and in live mode that is not what was checked:
   the host serves a build of some commit that may be newer than the one on disk. That gap is how a
   green run and a red run can both be honest an hour apart. So the live mode records the bytes it
   got: the status, the validator the host sent, and a hash of the body. Anyone can ask the host the
   same question later and see whether they are looking at the same site. */
let served = null;
if (LIVE) {
  try {
    const r = await fetchText(new URL(BASE, LIVE).href);
    served = {
      url: new URL(BASE, LIVE).href,
      status: r.status,
      lastModified: r.lastModified || 'no last-modified',
      etag: r.etag || 'no etag',
      bytes: Buffer.byteLength(r.body, 'utf8'),
      sha256: sha256(r.body),
    };
  } catch (e) {
    served = { url: new URL(BASE, LIVE).href, error: e.message };
  }
} else {
  const p = join(DIR, '404.html');
  served = existsSync(p)
    ? { dir: DIR, notFoundDocument: sha256(readFileSync(p)), files: readdirSync(DIR).length }
    : { dir: DIR, notFoundDocument: 'no 404.html', files: readdirSync(DIR).length };
}

/* ------------------------------------------------------------------ the report */

const where = DIR ? DIR : LIVE;
console.log(`check-links: ${where} at ${startedAt.toISOString()} (local ${startedAt.toString().replace(/ GMT.*$/, '')})`);
console.log(`  this checkout: ${treeIdentity()}`);
if (served.error) console.log(`  what it ran against: ${served.url} - could not read it: ${served.error}`);
else if (served.url) console.log(`  what it ran against: ${served.url} ${served.status}, last-modified ${served.lastModified}, etag ${served.etag}, ${served.bytes} bytes, sha256 ${served.sha256} of the body served`);
else console.log(`  what it ran against: ${served.dir}, ${served.files} entries at the top, 404 document sha256 ${served.notFoundDocument}`);
console.log(`checked ${done.size} path(s): ${targets.size} known, ${hard.length} failing`);
if (smallest.path !== null) console.log(`smallest page: ${smallest.path} with ${smallest.chars} character(s) of text`);
if (hard.length) {
  console.error('');
  for (const f of hard) console.error(`  [${f.what}] ${f.detail}`);
}
if (blocked.length) {
  console.log('');
  for (const b of blocked) {
    console.log(`  blocked: ${b.url}: ${b.status} to a browser, ${b.plain} to a plain client - a bot wall, not a dead link`);
  }
}
if (soft.length) {
  console.log('');
  for (const s of soft) console.log(`  note: [${s.what}] ${s.detail}`);
}
if (blind.length) {
  console.error('\ncheck-links: FAILED - the crawl could not see everything it claims to check:');
  for (const b of blind) console.error(`  ${b.what}: ${b.detail}`);
  console.error('  a run that could not widen through the sitemap is not evidence that the site is healthy.');
  process.exit(1);
}
if (hard.length) {
  console.error(`\ncheck-links: FAILED on ${where} - ${hard.length} link(s) with no page behind them.`);
  process.exit(1);
}
console.log(
  `\ncheck-links: ok on ${where} - every route the router knows and every internal link answers with its own page` +
    (blocked.length ? `; ${blocked.length} link(s) blocked by a bot wall and printed above, not counted as dead.` : '.')
);
