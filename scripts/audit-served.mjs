#!/usr/bin/env node
/* THIS FILE EXISTS TWICE IN THIS REPOSITORY. scripts/audit-served.mjs and
   deploy/pipeline/audit-served.mjs must stay byte-identical: the build and the publish each run one
   of them, and the runtime copy at /downloads/block/scripts/audit-served.mjs is refreshed from this
   path. The pair drifted twice in five days - the clean-URL mapping reached only the deploy copy on
   11 December, and the probe_source chain reached only the scripts copy on 13 December - so each
   copy was wrong in a way the other was not. Change both in one commit; scripts/mirror-copies.json
   pins the pair and scripts/check-mirror-copies.mjs refuses when the two disagree. */
/* Audit the SERVED tree, not the source.

   The site's own standard says committed, built and served are three different states.
   Nothing checked the third one, and it drifted: 314 of the 373 files in assets/ were
   reachable from no page, because every build adds new hashes and nothing removes the old
   ones. A green build says nothing about that.

   What this asserts (HARD - exit 1):
     * every asset a page references exists on disk
     * every page's canonical points at itself
     * every sitemap URL resolves to a served page
     * no secret-shaped string in served HTML or JS
     * every document in forms/manifest.json has its mirrored file on disk

   What it reports without failing (SOFT - exit 0, listed):
     * assets present but reachable from no page (build accumulation)
     * served pages missing from the sitemap
     * internal links that point at a path with no file

   Soft checks are listed, not fatal, because a check that is red on day one is a check
   nobody reads. Clear the backlog, then move a soft check to hard.

   Usage:
     node scripts/audit-served.mjs --dir /path/to/main-checkout
     node scripts/audit-served.mjs --dir . --json
*/
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const dirAt = args.indexOf('--dir');
const ROOT = dirAt >= 0 ? args[dirAt + 1] : '.';
const JSON_OUT = args.includes('--json');
const stateAt = args.indexOf('--assets-state');
/* The retention record: which files each retained generation needed. Without it the audit can only
   say "reachable from the current document", which is not the same question as "needed by anything
   the site still serves". Default is the file assets-union.py writes. */
const ASSETS_STATE = stateAt >= 0 ? args[stateAt + 1] : '/downloads/nightly/state/assets-prev.json';

/* THE GENERATION THIS TREE CARRIES (1 January 2027). assets-union.py writes the generation this build
   produced to assets-pending.json, and INGRESS keeps it out of the retention record until it is
   SERVED - a build that was made and never published must not enter the record. This audit runs
   before the push, on the very tree that carries that generation, so judging "every file the document
   reaches is in a retained generation" against the record alone refuses every publish whose build
   differs from the live one: on 1 January 2027 it refused a green build and named 26 files, all 26 of
   them the pending generation's. The pending generation is therefore an explicit input, and it counts
   only when it describes THIS tree - its entry must be the entry this document names. */
const pendingAt = args.indexOf('--assets-pending');
const ASSETS_PENDING = pendingAt >= 0 ? args[pendingAt + 1] : '/downloads/nightly/state/assets-pending.json';
const BASE = '/nursegulf/';

const hard = [];
const soft = [];
const hardFail = (what, detail) => hard.push({ what, detail });
const softNote = (what, detail) => soft.push({ what, detail });

if (!existsSync(ROOT)) {
  console.error(`audit-served: no such directory ${ROOT}`);
  process.exit(2);
}

/* The identity of the tree, so no number this prints can travel without its hash. A
   finding quoted without the revision it came from is how two agents spend an afternoon
   disagreeing about a line that was never the same line. */
const treeIdentity = (root) => {
  const git = (...a) => {
    try { return execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch { return ''; }
  };
  const hash = git('rev-parse', '--short', 'HEAD');
  if (!hash) return { branch: null, commit: null, dirty: null };
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD') || '(detached)';
  const dirty = git('status', '--porcelain', '--untracked-files=no').length > 0;
  return { branch, commit: hash, dirty };
};
const TREE = treeIdentity(ROOT);

const walk = (d, prefix = '') => {
  const out = [];
  for (const name of readdirSync(d)) {
    if (name === '.git' || name === 'node_modules') continue;
    const p = join(d, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(p).isDirectory()) out.push(...walk(p, rel));
    else out.push(rel);
  }
  return out;
};

const files = walk(ROOT);
/* A host-verification file is an HTML-shaped token, not a page. */
const NOT_A_PAGE = /^google[0-9a-f]+\.html$/;
const pages = files.filter((f) => (f === 'index.html' || f.endsWith('/index.html') || f.endsWith('.html')) && !NOT_A_PAGE.test(f));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

/* The URL a page is served at, so a canonical can be compared with it. */
const urlOf = (f) => (f === 'index.html' ? '/' : f.endsWith('/index.html') ? '/' + f.slice(0, -'index.html'.length) : '/' + f);

/* ---------------------------------------------------------------- references */

/* Every asset path a page names, whether in a tag attribute or inside an inline script. */
const ASSET_RE = /(?:^|["'(/])assets\/[A-Za-z0-9_.-]+\.(?:js|mjs|css|woff2|webp|png|svg)/g;
/* A chunk names its siblings as "./Name-hash.js" or "Name-hash.js"; they all live in
   assets/, so a bare name that exists there is the same reference. */
const CHUNK_RE = /["'](?:\.\/)?([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8})\.(?:js|mjs|css)["']/g;
const refsOf = (text) => {
  const out = new Set();
  for (const m of text.match(ASSET_RE) || []) out.add(m.replace(/^["'(/]/, ''));
  for (const m of text.matchAll(CHUNK_RE)) {
    const p = 'assets/' + m[1] + m[0].slice(m[0].lastIndexOf('.')).replace(/["']$/, '');
    out.add(p);
  }
  return out;
};

const pageRefs = new Map();
for (const p of pages) pageRefs.set(p, refsOf(read(p)));

/* A referenced asset that is not on disk is a 404 a visitor pays for. */
const onDisk = new Set(files);
const missing = new Set();
for (const [p, refs] of pageRefs) {
  for (const r of refs) if (!onDisk.has(r)) missing.add(`${r} (named by ${p})`);
}
for (const m of missing) hardFail('referenced asset is missing', m);

/* Reachability: walk the graph from every page's references through the modules those
   name. Anything in assets/ outside that closure is dead weight in the served tree. */
const closure = new Set();
const queue = [];
for (const refs of pageRefs.values()) for (const r of refs) if (!closure.has(r)) { closure.add(r); queue.push(r); }
while (queue.length) {
  const f = queue.pop();
  if (!onDisk.has(f) || !/\.(js|mjs|css)$/.test(f)) continue;
  for (const r of refsOf(read(f))) if (!closure.has(r)) { closure.add(r); queue.push(r); }
}
const assetsOnDisk = files.filter((f) => f.startsWith('assets/'));
const orphans = assetsOnDisk.filter((f) => !closure.has(f));
const bytes = (list) => list.reduce((s, f) => s + statSync(join(ROOT, f)).size, 0);

/* The retention record, read rather than assumed. A record that cannot be read is NOT-RUN, not a
   clean sweep: with no generations, every unreachable file would look like a true orphan. */
let generations = [];
let recordEntries = [];
let assetsStateState = 'ok';
if (!existsSync(ASSETS_STATE)) {
  assetsStateState = 'absent';
} else {
  try {
    const st = JSON.parse(readFileSync(ASSETS_STATE, 'utf8'));
    generations = (Array.isArray(st?.generations) ? st.generations : []).map((g) => (Array.isArray(g?.files) ? g.files.map((f) => `assets/${f}`) : []));
    recordEntries = (Array.isArray(st?.generations) ? st.generations : []).map((g) => (typeof g?.entry === 'string' ? g.entry : ''));
    if (!generations.length) assetsStateState = 'no-generations';
  } catch (e) {
    assetsStateState = 'unreadable';
  }
}

/* The pending generation: what this build produced, written by assets-union.py before this audit. */
let pendingFiles = [];
let pendingEntry = '';
let pendingState = 'absent';
if (existsSync(ASSETS_PENDING)) {
  try {
    const p = JSON.parse(readFileSync(ASSETS_PENDING, 'utf8'));
    const pf = Array.isArray(p?.files) ? p.files : [];
    pendingFiles = pf.filter((f) => typeof f === 'string').map((f) => `assets/${f}`);
    pendingEntry = typeof p?.entry === 'string' ? p.entry : '';
    pendingState = pendingFiles.length ? 'ok' : 'empty';
  } catch (e) {
    pendingState = 'unreadable';
  }
}

/* WHICH TREE THE RECORD DESCRIBES. The record is written by the publish, from the tree it is
   publishing; a fresh build tree names assets the record has never seen. Running the split there
   would report every live chunk as a live-page risk, which is the same mistake in the other
   direction - so a record that covers NONE of this tree's closure is a record about a different
   tree, and the split is NOT-RUN rather than a finding. A record that covers SOME of it is the real
   disagreement the hard finding is for. */
const liveAssets = [...closure].filter((f) => f.startsWith('assets/'));
/* The test is the record's newest ENTRY, not an overlap count: consecutive builds share most chunk
   hashes, so overlap is high for a tree the record has never seen and proves nothing. The entry is
   the one file a generation is identified by, and if it is not on disk this tree does not carry that
   generation - it is a build tree, or an older checkout, and the split is NOT-RUN there. */
const newest = generations.length ? generations[generations.length - 1] : null;
const newestEntry = newest && Array.isArray(newest) ? null : null;
const recordDescribesTree = assetsStateState === 'ok' && liveAssets.length > 0 && (() => {
  const entry = (recordEntries[recordEntries.length - 1] || '');
  return entry ? onDisk.has(`assets/${entry}`) : false;
})();
if (assetsStateState === 'ok' && !recordDescribesTree) assetsStateState = 'describes-another-tree';

/* It counts only if it describes this tree: its entry has to be the entry the current document names
   and that entry has to be on disk. A pending record about another build is ignored and said so - a
   stale record that quietly widened the retained set would be the same defect one layer over. */
const documentEntry = (() => {
  const html = existsSync(join(ROOT, 'index.html')) ? read('index.html') : '';
  const m = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/);
  return m ? `assets/${m[1]}` : '';
})();
const pendingApplies = pendingState === 'ok' && pendingEntry !== '' && `assets/${pendingEntry}` === documentEntry && onDisk.has(documentEntry);
const retained = pendingApplies ? [...generations, pendingFiles] : generations;

const split = recordDescribesTree
  ? classifyAssets({ onDisk: assetsOnDisk, currentClosure: liveAssets, generations: retained })
  : null;

if (pendingApplies) {
  softNote('the generation this tree carries counts as retained',
    `${pendingFiles.length} file(s), entry ${pendingEntry} - it is not in the retention record yet, because a generation enters the record only when it is served`);
} else if (pendingState === 'ok') {
  softNote('the pending generation is not this tree and was not counted',
    `its entry is ${pendingEntry || '(none)'} and the current document names ${documentEntry || '(none)'}`);
}

if (!split) {
  softNote('the orphan split cannot be computed: the retention record is not readable',
    `${ASSETS_STATE} is ${assetsStateState}, so a file reachable from no page cannot be told from a file an older generation still needs. The count below is the unreachable one and nothing more`);
}
if (split) {
  if (split.trueOrphans.length) {
    softNote('assets in NO retained generation (true orphans)',
      `${split.trueOrphans.length} of ${assetsOnDisk.length} files, ${(bytes(split.trueOrphans) / 1048576).toFixed(2)} MB - nothing the site serves or retains names these`);
  }
  if (split.floorCost.length) {
    softNote('assets kept for older retained generations (the cost of the floor, not a defect)',
      `${split.floorCost.length} of ${assetsOnDisk.length} files, ${(bytes(split.floorCost) / 1048576).toFixed(2)} MB, across ${generations.length} retained generation(s)`);
  }
  if (split.liveRisk.length) {
    hardFail('a file the current document reaches is in no retained generation',
      `${split.liveRisk.length} file(s): ${split.liveRisk.slice(0, 5).join(', ')} - the retention record and the served document disagree about a file the site is serving now, and the next prune trusts the record`);
  }
}

/* The repository records why each unlisted page is unlisted, in scripts/routes.mjs, and the
   sitemap step writes that list beside the sitemap as public/sitemap-excluded.json. Read it: this
   audit runs on the deployed tree, which has no scripts/, and without the list it can only guess -
   which is how it spent weeks calling eleven deliberately-unlisted pages a fault. */
const exclPath = join(ROOT, 'sitemap-excluded.json');
let excluded = null;
if (!existsSync(exclPath)) {
  hardFail('the tree does not say which pages are excluded from the sitemap, so an unlisted page cannot be judged',
    `${exclPath} is absent. A page that is unlisted and unjudged is not a pass.`);
} else {
  try { excluded = new Map(JSON.parse(readFileSync(exclPath, 'utf8')).map((e) => [e.path, e.reason])); }
  catch (e) { hardFail('sitemap-excluded.json could not be parsed, so an unlisted page cannot be judged', String(e)); }
}

const noCanonNoindex = [], noCanonRecorded = [];

/* ------------------------------------------------------------------- canonicals */

const titles = new Map();
/* Google Search Console verification files are served byte for byte because Google requires that
   exact file; they can never carry a title. Exempt that one path from the title check and from
   nothing else. A general "skip titleless pages" would switch the check off for the pages it most
   needs to catch. */
const VERIFICATION_FILE = /^google[0-9a-f]{16}\.html$/;
for (const p of pages) {
  const html = read(p);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [, ''])[1].trim();
  if (!title && !VERIFICATION_FILE.test(p.split('/').pop())) hardFail('page has no title', p);
  if (titles.has(title)) {
    const other = titles.get(title);
    /* Two pages sharing a title is only a defect if neither says which is canonical. */
    const canon = (h) => (h.match(/<link rel="canonical" href="([^"]+)"/) || [, ''])[1];
    if (canon(html) === canon(read(other))) softNote('two pages share a title and a canonical', `${p} and ${other}: "${title}"`);
    else hardFail('two pages share a title and point at different canonicals, so one title is claimed by two pages', `${p} and ${other}: "${title}"`);
  } else titles.set(title, p);

  if (p === '404.html') continue;
  const canon = (html.match(/<link rel="canonical" href="([^"]+)"/) || [, ''])[1];
  /* A standalone page (the privacy note) is reachable on its own and has no twin; a
     missing canonical there is a gap to close, not a lie. */
  if (!canon) {
    /* A MISSING CANONICAL IS A FAULT ONLY WHERE IT COSTS SOMETHING. A page that says noindex is not
       competing with anything, and a file the sitemap's exclusion list records (the Search Console
       verification file, the 404 document) is not a page at all. Everything else that is indexable
       and names no canonical form can be indexed under two addresses, which is the one thing in this
       family that actively misleads a search engine. */
    const noidx = /<meta[^>]+name=["']robots["'][^>]*noindex/i.test(html);
    const key = p.endsWith('/index.html') ? p.slice(0, -'/index.html'.length) : p;
    if (noidx) { noCanonNoindex.push(p); continue; }
    if (excluded && excluded.has(key)) { noCanonRecorded.push(p); continue; }
    hardFail('page is indexable, names no canonical, and nothing records why', p);
    continue;
  }
  const own = canon.replace(/^https?:\/\/[^/]+/, '');
  const expected = BASE + (urlOf(p) === '/' ? '' : urlOf(p).slice(1));
  if (own !== expected) {
    /* An alias (/study/ -> /learn/) is deliberate, and only wrong if its target is absent. */
    const target = own.replace(BASE.slice(0, -1), '').replace(/^\//, '').replace(/\/$/, '');
    /* the clean-URL mapping again: a canonical of drugs/<slug> is served by drugs/<slug>.html,
       which Cloudflare answers at the extensionless address */
    const served = target === '' ? onDisk.has('index.html')
      : onDisk.has(target + '/index.html') || onDisk.has(target) || onDisk.has(target + '.html');
    if (served) softNote('page canonicalises to another page (alias)', `${p} -> ${own}`);
    else hardFail('canonical points at nothing that is served', `${p}: ${own}`);
  }
}

/* --------------------------------------------------------------------- sitemap */

const sitemapPath = join(ROOT, 'sitemap.xml');
if (!existsSync(sitemapPath)) hardFail('no sitemap.xml', ROOT);
else {
  const locs = [...readFileSync(sitemapPath, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const servedPaths = new Set(pages.filter((p) => p !== '404.html').map((p) => urlOf(p).replace(/\/$/, '') || '/'));
  /* Cloudflare serves drugs/<slug>.html at drugs/<slug> and 308s the .html away, so the sitemap
     names the extensionless URL while the tree holds the file. Without this mapping the audit called
     139 correctly-listed pages unserved - the same clean-URL fact the sitemap change was made for. */
  const servedFor = (path) => servedPaths.has(path) || servedPaths.has(`${path}.html`);
  for (const loc of locs) {
    const path = loc.replace(/^https?:\/\/[^/]+/, '').replace(BASE.slice(0, -1), '').replace(/\/$/, '') || '/';
    if (!servedFor(path)) hardFail('sitemap lists a page that is not served', `${loc} -> ${path}`);
  }
  const listed = new Set(locs.map((l) => l.replace(/^https?:\/\/[^/]+/, '').replace(BASE.slice(0, -1), '').replace(/\/$/, '') || '/'));
  const unlisted = [...servedPaths]
    .filter((p) => !listed.has(p))
    /* the mirror of the mapping above: a file served at its extensionless URL is listed by that URL */
    .filter((p) => !(p.endsWith('.html') && listed.has(p.slice(0, -5))))
    .sort();
  /* AN UNLISTED PAGE IS NOT AUTOMATICALLY A FAULT, and this note treated it as one. On 26 December
     it named eleven pages on every publish: seven carry <meta name="robots" noindex> because they
     are the visitor's own state (progress, results, mistakes, redeem) or the owner's desk (admin,
     pay, maternal-child), and the rest are aliases whose canonical points at the page that IS
     listed (practice/all -> /practice/, study -> /learn/, privacy/ -> privacy.html). Every one has a
     written reason in scripts/routes.mjs EXCLUDED_FROM_SITEMAP, and the build's own coverage.mjs
     already refuses a served page that is in neither list - so this note was the audit re-deciding a
     question the repository answers, without reading the answer.
     What IS a fault is an indexable page, canonical to itself, that no sitemap names: a reader can
     reach it and no search engine is ever told it exists. That set is empty today, so it can stop a
     publish without stopping the site. */
  const pageFile = (p) => (p === '/' ? 'index.html' : p.endsWith('.html') ? p : join(p, 'index.html'));
  const genuine = [], byNoindex = [], byAlias = [], unreadable = [];
  for (const p of unlisted) {
    let html = '';
    try { html = readFileSync(join(ROOT, pageFile(p)), 'utf8'); }
    catch (e) { unreadable.push(p); continue; }
    const key = p.replace(/^\//, '');
    if (excluded && excluded.has(key)) { byNoindex.push(p); continue; }
    const m = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
    const cPath = m ? (m[1].replace(/^https?:\/\/[^/]+/, '').replace(BASE.slice(0, -1), '').replace(/\/$/, '') || '/') : '';
    if (cPath && cPath !== p) { byAlias.push(p); continue; }
    genuine.push(p);
  }
  if (genuine.length) {
    hardFail('served pages that are indexable, canonical to themselves and in no sitemap',
      `${genuine.length}: ${genuine.slice(0, 8).join(', ')}${genuine.length > 8 ? ', ...' : ''}`);
  }
  if (unreadable.length) {
    hardFail('served pages whose HTML could not be read, so their exclusion could not be judged',
      `${unreadable.length}: ${unreadable.slice(0, 8).join(', ')}`);
  }
  if (byNoindex.length || byAlias.length) {
    softNote('served pages unlisted by design (noindex or canonical elsewhere)',
      `${byNoindex.length} noindex, ${byAlias.length} alias, 0 indexable-and-unlisted`);
  }
}

/* ------------------------------------------------------------------ secrets */

/* A publishable key is public by design; a secret key, a service key or a private key
   in the served tree is not. */
const SECRET = /sb_secret_[A-Za-z0-9_-]{8,}|service_role\s*[:=]\s*["'][^"']{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJhbGciOiJSUzI1NiIs/;
for (const f of files) {
  if (!/\.(html|js|mjs|json|css)$/.test(f)) continue;
  const text = read(f);
  if (SECRET.test(text)) hardFail('secret-shaped string in the served tree', f);
}

/* -------------------------------------------------------------------- forms */
/* This section is kept identical in scripts/audit-served.mjs and deploy/pipeline/audit-served.mjs.
   Change the forms checks in one, change them in the other in the same commit: these two copies are
   what the build and the publish each run, and they had already drifted apart once. */

/* The forms page's dates are its product: every document it shows must still have its
   mirrored file, and the manifest must be dated from a real probe, not from an emit. */
/* THE COLLECTOR'S TWO FILES ARE NOT IN THIS TREE, AND THAT IS THE DESIGN (26 December 2026).
   forms/manifest.json and forms/state.json are collector state: both are gitignored on main and
   both are refused there by two separate guards, because main is what github.io serves and these are
   working records, not pages. The manifest is carried to cf-root's public/forms/ and the state to
   cf-root's forms/ (deploy/build-inputs.json names both, branches source and cf-root). This audit
   runs on the deployed tree, so it fetches them from the side that carries them. Before this the
   manifest was simply absent here and the whole per-document family reported "DID NOT RUN" on every
   publish - a check that could not look, reporting itself as a pass.
   A failed fetch is a refusal: the audit needs to see these files, and "could not look" is not a
   verdict. The state is read from cf-root's ROOT path, never from public/: it is carried so the audit
   and the build can read it, not so a reader can. */
const fetchFromCfRoot = (rel, servePath) => {
  const routes = [
    ['origin/cf-root in this tree', () => execFileSync('git', ['-C', ROOT, 'show', `origin/cf-root:${rel}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })],
    ['https://raw.githubusercontent.com/apdullah111/nursegulf/cf-root', () => execFileSync('curl', ['-fsS', '--max-time', '20', `https://raw.githubusercontent.com/apdullah111/nursegulf/cf-root/${rel}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })],
    ['https://nursegulf.pages.dev', () => execFileSync('curl', ['-fsS', '--max-time', '20', `https://nursegulf.pages.dev/${servePath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })],
  ];
  const tried = [];
  for (const [from, run] of routes) {
    try {
      const text = run();
      JSON.parse(text);
      const tmp = join(os.tmpdir(), `audit-${rel.replace(/[^a-z0-9]+/gi, '-')}-${process.pid}.json`);
      writeFileSync(tmp, text);
      return { path: tmp, from, tried };
    } catch (e) { tried.push(from); }
  }
  return { path: null, from: '', tried };
};

let manPath = join(ROOT, 'forms/manifest.json');
let manFrom = existsSync(manPath) ? 'this tree' : '';
if (!manFrom) {
  const r = fetchFromCfRoot('public/forms/manifest.json', 'forms/manifest.json');
  if (r.path) { manPath = r.path; manFrom = r.from; }
  else {
    hardFail('the forms manifest could not be read from the side that carries it, so the per-document mirror checks could not run',
      `tried ${r.tried.join('; ')} and this tree has none. A check that could not look is not a pass.`);
  }
}
if (!existsSync(manPath)) {
  /* A CHECK THAT DID NOT RUN IS NOT A CHECK THAT PASSED. The manifest is the sweep's diff base and
     lives in the actions cache now, so a cold cache means this tree has none - and until 22 December
     the whole per-document mirror check below simply vanished in that case, leaving a green that had
     looked at nothing. It is named as a finding instead, so "checked and clean" and "not checked"
     cannot be read as the same result. */
  soft.push({ what: 'forms manifest absent, per-document mirror checks DID NOT RUN',
    detail: `${manPath} is not in this tree (the actions cache was cold, or the collector has not run here). ` +
      'Every other check in this report ran; this one did not, and its absence is not a pass.' });
}
if (existsSync(manPath)) {
  const man = JSON.parse(readFileSync(manPath, 'utf8'));
  let statePath = join(ROOT, 'forms/state.json');
  let stateFrom = existsSync(statePath) ? 'this tree' : '';
  if (!stateFrom) {
    const r = fetchFromCfRoot('forms/state.json', 'forms/state.json');
    if (r.path) { statePath = r.path; stateFrom = r.from; }
    else {
      hardFail('the forms state could not be read from the side that carries it, so the manifest cannot be dated',
        `tried ${r.tried.join('; ')} and this tree has none. A check that could not look is not a pass.`);
    }
  }
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { documents: {} };
  const docs = man.documents || [];
  /* The page is what a candidate clicks, so the page is what decides whether this deploy goes
     out. The manifest is the collector's record of what it believes; on 10 December the record
     said files/<hash>.pdf while the page and the disk both said ../documents/files/<hash>.pdf,
     and a check aimed at the record refused a tree that would have served correctly. The
     record check stays below as a note, because two checks that can disagree are worth more
     than one, but it can no longer stop a deploy on its own. */
  const pagePath = join(ROOT, 'forms/index.html');
  if (existsSync(pagePath)) {
    const pageHtml = readFileSync(pagePath, 'utf8');
    const hrefs = [...pageHtml.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*\bdownload\b/g)].map((m) => m[1]);
    const broken = hrefs.filter((h) => {
      if (/^[a-z]+:/i.test(h) || h.startsWith('#')) return false;
      const clean = h.split('#')[0].split('?')[0];
      return !existsSync(join(ROOT, 'forms', decodeURIComponent(clean)));
    });
    if (broken.length) hardFail('forms page links a file that is not served', broken.slice(0, 5).join(', '));
    if (!hrefs.length) hardFail('forms page offers no download at all', '0 download links on forms/index.html');
  }
  const noFile = docs.filter((d) => d.download && !existsSync(join(ROOT, 'forms', d.download)));
  if (noFile.length) softNote('forms manifest download path does not resolve (record stale, page checked above)', `${noFile.length} of ${docs.length}`);
  const noState = docs.filter((d) => d.url && !state.documents[d.url]);
  if (noState.length) softNote('forms document not present in state.json (emit without a probe)', `${noState.length} of ${docs.length}`);
  /* The manifest says where its probe_at came from, so this no longer has to guess by comparing
     timestamps against a different job's record. forms/state.json is the five-hourly forms watcher's
     state, pulled back into the tree before every build, and the mirror stamp in it (last_mirror,
     called last_probe until 16 December) is when that watcher last FETCHED a file - not when it
     probed one.
       probe_source 'probe'    - a probe ran in this emit, nothing to say;
       'manifest'              - the page dates itself from the sweep the tree already recorded, and
                                 the note says how old that is;
       absent                  - a manifest written before the field existed: cross-check it below,
                                 and fail if the state cannot supply a mirror stamp to check it with. */
  /* The mirror stamp is read on EVERY path, not only where a manifest without probe_source lands.
     A guard behind a door is a guard that will be found open: while probe_source was present the
     audit accepted the manifest's own date and never consulted state at all, so a state that had
     silently lost last_mirror - a renamed field, a missing file, an empty documents map - passed
     quietly, and the loud failure sat in a branch most manifests never reach. Read it once here and
     fail when it is absent, whatever the manifest says about its own date. */
  const mirrors = docs.map((d) => state.documents[d.url] && state.documents[d.url].last_mirror).filter(Boolean).sort();
  /* A STATE THAT NEVER MOVES IS NOT A COLLECTOR THAT NEVER RUNS, AND UNTIL 26 DECEMBER NOTHING COULD
     TELL THEM APART. forms/state.json is written only when a sweep changes something, so a quiet
     fortnight and a broken carry look identical in the file. They do not look identical next to the
     collector's own liveness stamp: state/liveness/forms-floor.json records collector_last_success,
     and if a sweep has succeeded SINCE the state was written while the state has not moved, the
     pipeline is broken rather than idle. That was the state of the world this morning - the stamp
     said 10:29 that day, the tree's state said 22 December - and it took reading both to see it.
     Two conditions, two sentences: a collector that is past its own cadence is idle or stalled and a
     state that has not moved says nothing about it; only a collector that is on time and ahead of the
     state accuses the state. */
  const livenessPath = join(ROOT, 'state/liveness/forms-floor.json');
  const emitAt = state.last_emit || '';
  if (!existsSync(livenessPath)) {
    softNote('forms state cannot be judged against the collector: the liveness stamp is not in this tree',
      `${livenessPath} is absent, so a state that has not moved cannot be told from a collector that has not run`);
  } else {
    let live = null;
    try { live = JSON.parse(readFileSync(livenessPath, 'utf8')); }
    catch (e) { softNote('forms state cannot be judged against the collector: its liveness stamp could not be parsed', String(e)); }
    if (live) {
      const success = live.collector_last_success || live.last_success || '';
      const cadence = Number(live.cadence_minutes || 300);
      const retry = Number(live.retry_minutes || 30);
      const ageMin = success ? Math.round((Date.now() - Date.parse(success)) / 60000) : null;
      if (!success) {
        softNote('forms state cannot be judged against the collector: its liveness stamp names no success',
          `${livenessPath} carries no collector_last_success or last_success`);
      } else if (ageMin !== null && ageMin > cadence + retry) {
        softNote('the forms collector is past its own cadence, so a state that has not moved says nothing about it',
          `collector_last_success ${success}, ${ageMin}m old against a ${cadence}m cadence with ${retry}m of retry`);
      } else if (emitAt && Date.parse(success) > Date.parse(emitAt) + 60000) {
        softNote('the forms collector succeeded after this state was written and the state did not move',
          `collector_last_success ${success}, state last_emit ${emitAt}; the sweep is running and what it writes is not reaching the branch`);
      }
    }
  }
  if (docs.length && !mirrors.length) {
    hardFail('forms manifest cannot be dated: forms/state.json carries no last_mirror stamp',
      `${docs.length} document(s) in the manifest, ${Object.keys(state.documents || {}).length} in state`
      + (man.probe_at ? `, manifest probe_at ${man.probe_at}` : ', and the manifest carries no probe_at either'));
  }
  if (man.probe_source === 'probe') {
    /* nothing to note: the sweep time is this run's own probe */
  } else if (man.probe_source && man.probe_at) {
    const ageH = Math.round((Date.now() - Date.parse(man.probe_at)) / 3600000);
    softNote(`forms manifest dates its sweep from an older probe (probe_source ${man.probe_source})`,
             `${man.probe_at}, ${ageH}h old at publish`);
  } else {
    /* A manifest that does not say where its date came from can only be checked against what this
       tree did, and that check has to be able to fail. It read state's last_probe until 16 December,
       which the mirror stage writes (when a file was last FETCHED, not probed). The field it reads
       is last_mirror, and the absence of a mirror stamp is now a hard failure above, on every path. */
    if (man.probe_at) {
      const newest = mirrors[mirrors.length - 1];
      if (man.probe_at < newest) {
        hardFail('forms manifest probe_at predates the newest mirror in its own state', `manifest ${man.probe_at} < state ${newest}`);
      } else if (man.probe_at === man.generated_at) {
        /* No producer named, and the date it prints is the moment it was built: that is the shape an
           emit clock has. The check this replaces compared probe_at against state's newest
           last_probe, which the mirror stage writes, so it was asking a mirror attempt to vouch for
           a sweep. */
        softNote('forms manifest carries no probe_source and its probe_at equals its generated_at, so the page may be dating itself from a build', `probe_at ${man.probe_at} = generated_at`);
      }
    }
  }
  const stale = docs.filter((d) => d.last_verified && man.probe_at && d.last_verified < man.probe_at);
  if (stale.length) softNote('forms documents whose last_verified is older than the sweep', `${stale.length} of ${docs.length}`);
}

/* ---------------------------------------------------------------- the orphan split */

/**
 * "Reachable from no page" was the only question this audit asked about assets/, and on 26 December
 * it printed 26.66 MB "orphaned" for a tree where NOT ONE file was an orphan: 81 files were reachable
 * from the current document, and the other 160 were kept because six retained generations still name
 * them. A number that describes the cost of a policy was being read as a defect, and the reading
 * invited deleting files the retention floor exists to keep.
 *
 * The split, given what is on disk, what the current document reaches, and what each retained
 * generation names:
 *   - trueOrphans: on disk, in the current closure, in NO generation. This should be zero.
 *   - floorCost:   on disk, not in the current closure, in some generation. The cost of the floor.
 *   - liveRisk:    in the current closure and on disk, but in no generation's record. The record and
 *                  the live document disagree about a file the site is serving right now; that is a
 *                  hard finding, because the next prune trusts the record.
 * A file in the current closure never appears in the first two lines: a bug there would report live
 * chunks as garbage and invite exactly the deletion this split exists to prevent.
 */
export function classifyAssets({ onDisk = [], currentClosure = [], generations = [] } = {}) {
  const gen = new Set();
  for (const g of generations) for (const f of g || []) gen.add(f);
  const live = new Set(currentClosure);
  const trueOrphans = [];
  const floorCost = [];
  const liveRisk = [];
  for (const f of onDisk) {
    if (live.has(f)) { if (!gen.has(f)) liveRisk.push(f); continue; }
    if (gen.has(f)) floorCost.push(f);
    else trueOrphans.push(f);
  }
  return { trueOrphans, floorCost, liveRisk };
}

function selfTest() {
  const cases = [];
  const check = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    cases.push([name, ok, got, want]);
  };
  const onDisk = ['a-live.js', 'a-old.js', 'a-dead.js'];
  const currentClosure = ['a-live.js'];
  const generations = [['a-live.js', 'a-old.js']];
  const split = classifyAssets({ onDisk, currentClosure, generations });
  check('a file in no generation at all is a true orphan', split.trueOrphans, ['a-dead.js']);
  check('a file only an older generation needs is the cost of the floor, not an orphan', split.floorCost, ['a-old.js']);
  check('a file the current document reaches appears in neither line', split.trueOrphans.concat(split.floorCost), ['a-dead.js', 'a-old.js']);
  check('a live file missing from the record is a live-page risk', split.liveRisk, []);
  const risk = classifyAssets({ onDisk: ['a-live.js'], currentClosure: ['a-live.js'], generations: [['a-old.js']] });
  check('a live file the record does not know is reported as live risk', risk.liveRisk, ['a-live.js']);
  check('and it is not also reported as an orphan', risk.trueOrphans, []);

  // THE CANONICAL RULES, PLANTED (main, 26 December 2026). The canonical family landed today and this
  // audit is the gate that reads it, so the rules it enforces need a case that makes them fail. The
  // fixture is a temp dist tree with one page of each fault, and the audit is run as a caller runs it:
  // the verdicts are read from its output, not from a helper that could drift from the loop.
  const dir = mkdtempSync(join(os.tmpdir(), 'audit-canon-'));
  const page = (rel, html) => {
    const p = join(dir, rel === '.' ? '' : rel, 'index.html');
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, html);
  };
  page('.', '<html><head><title>Home</title><link rel="canonical" href="/nursegulf/" /></head><body>home</body></html>');
  page('alias', '<html><head><title>Home</title><link rel="canonical" href="/nursegulf/alias/" /></head><body>a</body></html>');
  page('bare', '<html><head><title>Bare</title></head><body>b</body></html>');
  page('dangling', '<html><head><title>Dangling</title><link rel="canonical" href="/nursegulf/nothing/" /></head><body>d</body></html>');
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--dir', dir], { encoding: 'utf8' });
  const out = (run.stdout || '') + (run.stderr || '');
  rmSync(dir, { recursive: true, force: true });
  check('an indexable page with no canonical is a hard failure', out.includes('page is indexable, names no canonical'), true);
  check('a canonical pointing at nothing served is a hard failure', out.includes('canonical points at nothing that is served'), true);
  check('two pages sharing a title with different canonicals is a hard failure', out.includes('two pages share a title and point at different canonicals'), true);

  // THE PENDING GENERATION (1 January 2027), run as a caller runs it. The audit gates a publish before
  // the push, on the tree that carries the generation this build produced, and INGRESS keeps that
  // generation out of the record until it is served. Both outcomes are planted: with the pending
  // generation the live file is not a risk, and with a pending record that names the right entry but
  // omits the file, the same tree is refused. A check that only ever passes is not a check.
  const dir2 = mkdtempSync(join(os.tmpdir(), 'audit-pending-'));
  const w2 = (rel, text) => { const q = join(dir2, rel); mkdirSync(dirname(q), { recursive: true }); writeFileSync(q, text); };
  w2('index.html', '<html><head><title>Home</title><link rel="canonical" href="/nursegulf/" /><script src="assets/index-AAAA1111.js"></script></head><body>home</body></html>');
  w2('sitemap.xml', '<urlset><url><loc>https://nursegulf.pages.dev/</loc></url></urlset>');
  w2('sitemap-excluded.json', '[]');
  w2('assets/index-AAAA1111.js', 'export const a = 1;\n');
  w2('assets/index-OLD00000.js', 'export const b = 2;\n');
  const prevState = join(dir2, 'state-prev.json');
  writeFileSync(prevState, JSON.stringify({ generations: [{ entry: 'index-OLD00000.js', files: ['index-OLD00000.js'] }] }));
  const pendOk = join(dir2, 'state-pending-ok.json');
  writeFileSync(pendOk, JSON.stringify({ entry: 'index-AAAA1111.js', files: ['index-AAAA1111.js'] }));
  const pendShort = join(dir2, 'state-pending-short.json');
  writeFileSync(pendShort, JSON.stringify({ entry: 'index-AAAA1111.js', files: ['index-OTHER01.js'] }));
  const pendOther = join(dir2, 'state-pending-other.json');
  writeFileSync(pendOther, JSON.stringify({ entry: 'index-OTHER02.js', files: ['index-AAAA1111.js'] }));
  const run2 = (pending) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--dir', dir2, '--assets-state', prevState, '--assets-pending', pending], { encoding: 'utf8' });
  const RISK = 'a file the current document reaches is in no retained generation';
  const okRun = run2(pendOk);
  const okOut = (okRun.stdout || '') + (okRun.stderr || '');
  check('a live file the pending generation names is not a live-page risk', okOut.includes(RISK), false);
  const shortRun = run2(pendShort);
  const shortOut = (shortRun.stdout || '') + (shortRun.stderr || '');
  check('a live file in neither the pending generation nor a retained one is refused', shortOut.includes(RISK), true);
  check('and the refusal exits non-zero', shortRun.status !== 0, true);
  const otherRun = run2(pendOther);
  const otherOut = (otherRun.stdout || '') + (otherRun.stderr || '');
  check('a pending record about another build does not widen the retained set', otherOut.includes(RISK), true);
  check('and it says so', otherOut.includes('the pending generation is not this tree and was not counted'), true);
  rmSync(dir2, { recursive: true, force: true });
  const bad = cases.filter((c) => !c[1]);
  for (const [name, ok, got, want] of cases) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` - got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`}`);
  if (bad.length) { console.log('audit-served: SELF-TEST FAILED - the check does not behave as claimed'); process.exit(2); }
  console.log(`audit-served: self-test passes - ${cases.length} case(s)`);
  process.exit(0);
}

if (args.includes('--self-test')) selfTest();

/* ---------------------------------------------------------------- the result */

const report = {
  root: ROOT,
  tree: TREE,
  pages: pages.length,
  assets: {
    onDisk: assetsOnDisk.length,
    reachable: assetsOnDisk.length - orphans.length,
    unreachable: orphans.length,
    unreachableBytesMB: +(bytes(orphans) / 1048576).toFixed(2),
    trueOrphans: split ? split.trueOrphans.length : null,
    trueOrphanBytesMB: split ? +(bytes(split.trueOrphans) / 1048576).toFixed(2) : null,
    floorCost: split ? split.floorCost.length : null,
    floorCostBytesMB: split ? +(bytes(split.floorCost) / 1048576).toFixed(2) : null,
    generations: assetsStateState === 'ok' ? generations.length : null,
    record: assetsStateState,
  },
  hard,
  soft,
};

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const id = TREE.commit ? ` (${TREE.branch} @ ${TREE.commit}${TREE.dirty ? ', dirty' : ', clean'})` : ' (not a git tree)';
  console.log(`audit-served: ${ROOT}${id}`);
  const a = report.assets;
  console.log(`  pages ${report.pages}, assets ${a.onDisk} on disk, ${a.reachable} reachable from the current document, ${a.unreachable} unreachable (${a.unreachableBytesMB} MB)`);
  if (a.record === 'ok') {
    console.log(`  of the ${a.unreachable} unreachable: ${a.trueOrphans} in no retained generation (${a.trueOrphanBytesMB} MB, true orphans), ${a.floorCost} kept for older generations (${a.floorCostBytesMB} MB, the cost of keeping ${a.generations} generations)`);
  } else {
    console.log(`  the split is NOT-RUN: the retention record is ${a.record}, so unreachable files cannot be told from retained ones`);
  }
  console.log(`  hard failures ${hard.length}`);
  for (const h of hard) console.log(`    FAIL  ${h.what}: ${h.detail}`);
  console.log(`  findings ${soft.length}`);
  for (const s of soft) console.log(`    note  ${s.what}: ${s.detail}`);
}

process.exit(hard.length ? 1 : 0);
