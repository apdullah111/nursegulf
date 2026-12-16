#!/usr/bin/env node
/**
 * Refuses to build a site whose jobs page would print a number larger than the links it can open.
 *
 * The page prints the row count for a country ("24 open vacancies in 15 listings") and renders one
 * card per advert, with every requisition of that advert inside it. Those two numbers agree only when
 * the page's own canonicaliser keeps every advert distinct. On 2026-12-16 it did not: it stripped the
 * whole query string, so every posting a board publishes on one path with its id in the query became
 * a single advert. Saudi Arabia printed 24 vacancies and opened 21 links, Lebanon 4 and 1, Italy 28
 * and 1. A reader who counted what they could open was right and the page was wrong.
 *
 * This runs the page's real groupRequisitions over the feed the build is about to ship, rather than a
 * copy of its logic: a copy would go green the day the original changed, which is the failure mode
 * this whole check exists to catch. It compiles src/jobs.ts with the repo's own tsc, imports it, and
 * compares the printed number with the number of links a reader can reach.
 *
 * A row that cannot be opened is a row the printed count must not include, so a country that fails
 * fails the build. It names the country and both numbers.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const FEEDS = [path.join(ROOT, 'public', 'jobs', 'index.json'), path.join(ROOT, 'jobs', 'index.json')];

const feedPath = FEEDS.find((p) => fs.existsSync(p));
if (!feedPath) {
  console.error('jobs-openable FAILED: no jobs feed in the tree (looked in public/jobs/index.json and jobs/index.json)');
  process.exit(1);
}

/* Compiled in a scratch directory: src/jobs.ts has no imports of its own, and a directory with no
   tsconfig in it is the one arrangement tsc accepts a single file in on every version we build with. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-openable-'));
const scratch = path.join(tmp, 'src');
const outDir = path.join(tmp, 'out');
fs.mkdirSync(scratch, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'src', 'jobs.ts'), path.join(scratch, 'jobs.ts'));
/* A project file of our own, in our own directory: passing a file on the command line while the
   repo's tsconfig.json is in scope makes tsc refuse (TS5112), and the repo's config also carries
   settings this check does not want. */
fs.writeFileSync(path.join(scratch, 'tsconfig.json'), JSON.stringify({
  compilerOptions: { target: 'es2022', module: 'esnext', moduleResolution: 'bundler', skipLibCheck: true, outDir: '../out', rootDir: '.' },
  files: ['jobs.ts'],
}, null, 2));
/* The repo's own compiler, by path, not `npx` from a scratch directory: npx resolves relative to the
   working directory, which here has no node_modules, so on a runner without a global TypeScript it
   finds nothing and the step fails for a reason that has nothing to do with the feed. */
const localTsc = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const tscArgs = ['-p', path.join(scratch, 'tsconfig.json')];
try {
  if (fs.existsSync(localTsc)) {
    execFileSync(process.execPath, [localTsc, ...tscArgs], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  } else {
    execFileSync('npx', ['--no-install', 'tsc', ...tscArgs], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  }
} catch (e) {
  console.error('jobs-openable FAILED: could not compile src/jobs.ts to test the grouping');
  console.error(String(e.stdout || '') + String(e.stderr || ''));
  process.exit(1);
}
/* tsc emits ESM; a bare .js in a directory with no package.json is CommonJS to Node 20, which is what
   CI runs, so the import below would fail there while passing on a newer local Node. Say what it is. */
fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify({ type: 'module' }));

const compiled = path.join(outDir, 'jobs.js');
if (!fs.existsSync(compiled)) {
  console.error(`jobs-openable FAILED: tsc produced no ${compiled}`);
  process.exit(1);
}

const { groupRequisitions } = await import(pathToFileURL(compiled).href);
const feed = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
const errs = [];
let checked = 0;
for (const c of feed.countries || []) {
  const jobs = c.jobs || [];
  const printed = typeof c.count === 'number' ? c.count : jobs.length;
  if (printed !== jobs.length) {
    errs.push(`${c.code}: the file prints ${printed} vacancies but holds ${jobs.length} rows`);
  }
  const cards = groupRequisitions(jobs);
  const links = cards.reduce((n, k) => n + (k.requisitions && k.requisitions.length ? k.requisitions.length : 1), 0);
  checked++;
  if (links !== printed) {
    errs.push(`${c.code}: prints ${printed} vacancies, opens ${links} links in ${cards.length} listings`
      + ` - ${printed - links} posting(s) the reader cannot reach`);
  }
}
if (errs.length) {
  console.error('jobs-openable FAILED: ' + path.relative(ROOT, feedPath) + ' generated ' + (feed.generated_at || 'undated'));
  for (const e of errs) console.error('  ' + e);
  process.exit(1);
}
console.log(`jobs-openable ok: ${checked} countries, every printed vacancy openable (${path.relative(ROOT, feedPath)} generated ${feed.generated_at || 'undated'})`);
