#!/usr/bin/env node
/* Every URL the sitemap announces must be a page in the tree being pushed.
 *
 * WHY THIS EXISTS, and why it is not a status check: a page that has been withdrawn does not stop
 * answering. The site replaces it with a TOMBSTONE - a small file carrying a noindex robots meta and
 * a sentence saying the page was removed rather than moved - and that file answers 200. So a probe
 * that reads status codes says the URL is fine while the page behind it tells every crawler to
 * ignore it, which for an announced URL is the same failure as a 404 and invisible to anything that
 * does not read the file. The guardian's served-state gate learned this first; this is the same rule
 * applied to the tree before it is pushed, where the answer can still stop the publish.
 *
 * WHAT IT REFUSES ON, and nothing else:
 *   - a sitemap URL with no file in the tree (MISSING);
 *   - a sitemap URL whose file is a tombstone or carries a noindex meta (TOMBSTONE).
 * A page that exists but is not in this build is NOT a failure here: the build produces pages the
 * sitemap does not list yet, and the deploy tree keeps a page until the orphan reconcile removes it.
 * That asymmetry is the whole point - the sitemap is a promise about what is announced, not an
 * inventory of what exists.
 *
 * It runs against the tree AFTER the orphan reconcile, because that step is what deletes a page the
 * build no longer produces; reading before it would report a page that is about to be deleted as
 * present, and reading the dist instead of the tree would miss the reconcile entirely.
 *
 * Usage: node scripts/check-sitemap-dist.mjs --dir <tree> [--sitemap <file>] [--quiet]
 * Exit 0 clean, 1 refused, 2 the check could not run (missing sitemap or directory).
 */
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* THE CONTROL. A gate that has never been seen failing is not a gate, and this one has the power to
   stop a publish - so it proves itself on a tree built here, with no fixtures checked into the repo:
   one page that is fine, one that is a tombstone, and one URL the tree does not have at all. It must
   refuse, and it must NAME both bad URLs. Then the same tree with only the good URL must pass, which
   is the other half: a checker that refuses everything is as useless as one that refuses nothing. */
const selfTest = () => {
  const root = mkdtempSync(join(tmpdir(), 'sitemap-dist-selftest-'));
  const tree = join(root, 'tree');
  const failures = [];
  try {
    mkdirSync(join(tree, 'good'), { recursive: true });
    writeFileSync(join(tree, 'good', 'index.html'), '<html><head><title>Good</title></head><body><h1>ok</h1></body></html>');
    mkdirSync(join(tree, 'gone'), { recursive: true });
    writeFileSync(join(tree, 'gone', 'index.html'),
      '<html><head><meta name="robots" content="noindex"><title>Removed</title></head><body><p>This page has been removed.</p></body></html>');
    const urlset = (locs) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map((l) => `  <url><loc>${l}</loc></url>`).join('\n')}\n</urlset>\n`;
    const mixed = join(root, 'mixed.xml');
    writeFileSync(mixed, urlset(['https://example.test/good/', 'https://example.test/gone/', 'https://example.test/never-existed/']));
    const clean = join(root, 'clean.xml');
    writeFileSync(clean, urlset(['https://example.test/good/']));
    const run = (sitemap) => {
      try {
        return { code: 0, out: execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--dir', tree, '--sitemap', sitemap], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
      } catch (e) {
        return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
      }
    };
    const bad = run(mixed);
    if (bad.code !== 1) failures.push(`a sitemap with two bad URLs did not refuse (exit ${bad.code})`);
    if (!/never-existed/.test(bad.out)) failures.push('the gate did not NAME the URL the tree does not have');
    if (!/TOMBSTONE[^\n]*\/gone\//.test(bad.out)) failures.push('the gate did not NAME the tombstoned page as a tombstone');
    if (!/1 served/.test(bad.out)) failures.push('the gate did not count the good page as served');
    const good = run(clean);
    if (good.code !== 0) failures.push(`a clean sitemap was refused (exit ${good.code}): ${good.out.trim().slice(0, 200)}`);
    for (const f of failures) console.error(`check-sitemap-dist: CONTROL FAILED - ${f}`);
    console.log(failures.length ? 'SELFTEST FAIL' : 'SELFTEST PASS');
    return failures.length ? 1 : 0;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

if (process.argv.includes('--self-test')) process.exit(selfTest());

const args = process.argv.slice(2);
/* REPORT-ONLY MODE, because a gate that can take the site down has to prove itself first. Run with --report-only
   against a tree you know is good: it prints exactly what it would have refused on and exits 0, so the gate can be
   watched before it is given the power to stop a publish. A gate that has never been seen passing is as dangerous as
   one that has never been seen failing. */
const reportOnly = process.argv.includes('--report-only');
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const quiet = args.includes('--quiet');
const dir = resolve(opt('dir', 'dist'));
const sitemapPath = resolve(opt('sitemap', join(dir, 'sitemap.xml')));

if (!existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error(`check-sitemap-dist: no such directory: ${dir}`);
  process.exit(2);
}
if (!existsSync(sitemapPath)) {
  console.error(`check-sitemap-dist: no sitemap at ${sitemapPath}`);
  process.exit(2);
}

const xml = readFileSync(sitemapPath, 'utf8');
const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
if (!locs.length) {
  console.error('check-sitemap-dist: the sitemap lists no URLs at all');
  process.exit(2);
}

/* A tombstone is recognised by what it SAYS, not by its size: the two markers are the robots meta
   that tells a crawler to ignore the page and the sentence that tells a reader the page is gone.
   Size is reported for a human reading the failure, never used as the test. */
const isTombstone = (html) =>
  /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html) ||
  /<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]*name=["']robots["']/i.test(html) ||
  /this hospital page has been removed/i.test(html) ||
  /this page has been removed/i.test(html);

/* URL path -> file. A directory URL is served from its index.html; a leaf URL is a file with .html
   appended, which is the shape the drug library uses (drugs/metronidazole.html for
   /drugs/metronidazole). Both are tried before a URL is called missing. */
function candidates(urlPath) {
  const p = urlPath.replace(/^\/+/, '');
  if (p === '' || p.endsWith('/')) return [join(dir, p, 'index.html')];
  return [join(dir, `${p}.html`), join(dir, p, 'index.html')];
}

const missing = [];
const tombstoned = [];
let ok = 0;
for (const loc of locs) {
  let urlPath;
  try {
    urlPath = new URL(loc).pathname;
  } catch {
    missing.push([loc, 'unparseable URL']);
    continue;
  }
  const found = candidates(urlPath).find((f) => existsSync(f) && statSync(f).isFile());
  if (!found) {
    missing.push([loc, 'no file in the tree']);
    continue;
  }
  const html = readFileSync(found, 'utf8');
  if (isTombstone(html)) {
    tombstoned.push([loc, `${found} is a tombstone (${Buffer.byteLength(html)} bytes)`]);
    continue;
  }
  ok += 1;
}

if (!quiet) {
  console.log(
    `sitemap-vs-tree: ${locs.length} URLs, ${ok} served, ${missing.length} missing, ${tombstoned.length} tombstoned (tree ${dir})`,
  );
  for (const [u, why] of missing) console.log(`  MISSING   ${u}  ${why}`);
  for (const [u, why] of tombstoned) console.log(`  TOMBSTONE ${u}  ${why}`);
}
if (missing.length || tombstoned.length) {
  console.error(
    `${reportOnly ? 'WOULD REFUSE' : 'REFUSED'}: the sitemap announces ${missing.length + tombstoned.length} URL(s) the tree being pushed does not serve as pages.`,
  );
  process.exit(reportOnly ? 0 : 1);
}
process.exit(0);
