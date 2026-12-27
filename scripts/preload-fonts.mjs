#!/usr/bin/env node
/**
 * preload-fonts.mjs - put the two latin font files in the document head, after the build emits them.
 *
 * WHY. Measured on a throttled phone at 02:00 on 27 December 2026: /credits/ pulls three font files,
 * 161 KB, and none of them is preloaded - the only preloads in the head are the two poster images. The
 * fonts are discovered only after the stylesheet parses and its @font-face rules are matched, which on a
 * slow connection is a round trip after the round trip. Preloading the two files a reader's first paint
 * actually needs costs nothing in design terms: same families, same weights, same unicode-range.
 *
 * WHY IT IS A BUILD STEP. The file names carry Vite's content hash, so no hand-written link can name
 * them, and a hand-written one would go stale on the next font change. This runs after `vite build`,
 * reads the emitted stylesheet, finds the @font-face whose unicode-range covers latin (U+0000-00FF), one
 * per family, and inserts a preload for each before the first stylesheet link.
 *
 * WHAT IT REFUSES TO DO. It does not guess: if a family has no latin face, or the stylesheet cannot be
 * read, it exits 3 with the reason rather than injecting nothing and reporting success. A step that
 * cannot find what it is for must not look like a step that found it and had nothing to do.
 *
 * Usage: node scripts/preload-fonts.mjs [--dist dist]
 *        node scripts/preload-fonts.mjs --self-test
 * Exit 0 injected or already present, 2 the self-test failed, 3 could not run.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LATIN = 'U+0000-00FF';

/** The latin face of each family in a stylesheet, in the order the faces appear. */
export function latinFaces(css) {
  const faces = [];
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = m[1];
    const family = /font-family\s*:\s*([^;]+)/.exec(body)?.[1]?.trim().replace(/^["']|["']$/g, '');
    const url = /url\(\s*([^)]+?\.woff2)\s*\)/.exec(body)?.[1]?.trim().replace(/^["']|["']$/g, '');
    const range = /unicode-range\s*:\s*([^;]+)/.exec(body)?.[1]?.trim();
    if (!family || !url || !range) continue;
    if (!range.includes(LATIN)) continue;
    faces.push({ family, url, range });
  }
  // One per family: the first latin face named for that family.
  const seen = new Set();
  return faces.filter((f) => (seen.has(f.family) ? false : (seen.add(f.family), true)));
}

function inject(html, faces) {
  const missing = faces.filter((f) => !html.includes(`rel="preload" as="font"` ) || !html.includes(f.url));
  const tags = faces
    .filter((f) => !html.includes(`href="${f.url}"`))
    .map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${f.url}" />`);
  if (!tags.length) return { html, added: [] };
  const at = html.search(/<link[^>]*rel="stylesheet"/);
  if (at === -1) return { html: null, added: [], why: 'the document has no stylesheet link to put the preloads before' };
  return { html: html.slice(0, at) + tags.join('') + html.slice(at), added: tags };
}

if (process.argv.includes('--self-test')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preload-fonts-'));
  const cases = [];
  const build = (name, css, html) => {
    const d = path.join(dir, name);
    fs.mkdirSync(path.join(d, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(d, 'assets', 'app.css'), css);
    for (const f of ['pjs-latin.woff2', 'pjs-cyrillic.woff2', 'inter-latin.woff2', 'inter-cyrillic.woff2', 'x.woff2']) {
      fs.writeFileSync(path.join(d, 'assets', f), 'wOF2');
    }
    fs.writeFileSync(path.join(d, 'index.html'), html);
    return d;
  };
  const HTML = '<html><head><link rel="modulepreload" href="/a.js"><link rel="stylesheet" crossorigin href="/assets/app.css"><title>t</title></head><body></body></html>';
  const CSS = [
    '@font-face{font-family:Plus Jakarta Sans Variable;src:url(/assets/pjs-cyrillic.woff2) format("woff2-variations");unicode-range:U+0460-052F}',
    '@font-face{font-family:Plus Jakarta Sans Variable;src:url(/assets/pjs-latin.woff2) format("woff2-variations");unicode-range:U+0000-00FF,U+0131}',
    '@font-face{font-family:Inter Variable;src:url(/assets/inter-cyrillic.woff2) format("woff2-variations");unicode-range:U+0301,U+0400-045F}',
    '@font-face{font-family:Inter Variable;src:url(/assets/inter-latin.woff2) format("woff2-variations");unicode-range:U+0000-00FF,U+0131}',
  ].join('');
  const run = (d) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--dist', d], { encoding: 'utf8' });

  const good = build('good', CSS, HTML);
  const r1 = run(good);
  const after = fs.readFileSync(path.join(good, 'index.html'), 'utf8');
  if (r1.status !== 0) cases.push(`a normal build was not injected (exit ${r1.status}): ${r1.stderr.trim().split('\n')[0]}`);
  if ((after.match(/rel="preload" as="font"/g) || []).length !== 2) cases.push(`expected 2 font preloads, found ${(after.match(/rel="preload" as="font"/g) || []).length}`);
  if (!after.includes('/assets/pjs-latin.woff2') || !after.includes('/assets/inter-latin.woff2')) cases.push('the latin faces were not the ones chosen');
  if (after.includes('cyrillic')) cases.push('a non-latin face was preloaded');
  if (after.indexOf('rel="preload" as="font"') > after.indexOf('rel="stylesheet"')) cases.push('the preloads were inserted after the stylesheet, where they buy nothing');
  const r2 = run(good);
  const twice = fs.readFileSync(path.join(good, 'index.html'), 'utf8');
  if (r2.status !== 0) cases.push(`a second run failed (exit ${r2.status})`);
  if ((twice.match(/rel="preload" as="font"/g) || []).length !== 2) cases.push(`a second run duplicated the preloads (${(twice.match(/rel="preload" as="font"/g) || []).length} found)`);

  const noLatin = build('nolatin', '@font-face{font-family:X;src:url(/assets/x.woff2) format("woff2");unicode-range:U+0400-045F}', HTML);
  const r3 = run(noLatin);
  if (r3.status !== 3) cases.push(`a stylesheet with no latin face should exit 3, got ${r3.status}`);
  else if (!/NOT-RUN/.test(`${r3.stdout}${r3.stderr}`)) cases.push('the refusal did not say NOT-RUN');

  const noCss = build('nocss', '', HTML);
  fs.rmSync(path.join(noCss, 'assets', 'app.css'));
  const r4 = run(noCss);
  if (r4.status !== 3) cases.push(`a missing stylesheet should exit 3, got ${r4.status}`);

  fs.rmSync(dir, { recursive: true, force: true });
  if (cases.length) {
    console.error('preload-fonts: SELF-TEST FAILED - the step does not do what it claims');
    for (const c of cases) console.error('  ' + c);
    process.exit(2);
  }
  console.log('preload-fonts: self-test passes - 5 case(s): two latin faces chosen, non-latin refused, inserted before the stylesheet, idempotent, and NOT-RUN when it cannot find a latin face or the stylesheet');
  process.exit(0);
}

/** A built URL can carry the host's base path (/nursegulf/assets/x.css) while the file sits at
 *  dist/assets/x.css, so the file is found by name inside the dist's assets directory when the literal
 *  path is not there. */
function findAsset(dist, url) {
  const literal = path.join(dist, url.replace(/^\//, ''));
  if (fs.existsSync(literal)) return literal;
  const byName = path.join(dist, 'assets', path.basename(url));
  return fs.existsSync(byName) ? byName : null;
}

/* ---- THE /credits/ SCOPE, AND WHY IT EXISTS ------------------------------------------------
 * Same-session A/B on 27 December 2026 - two sessions, three runs a side, alternating, a fresh browser
 * per run, the only difference being these two links removed from the served HTML:
 *   session 1: 5,296 ms with the preloads (spread 72) against 4,572 without (spread 268) - delta 724
 *   session 2: 5,140 ms with the preloads (spread 48) against 3,944 without (spread 296) - delta 1,196
 * Both deltas exceed the larger spread in their own session, the direction repeats, and the
 * largest-paint element changed with the variant (P.ui-lede with the preloads, P without): two fonts
 * competing for a 1.6 Mbps link with this route's script. So the shell keeps its preloads for every
 * route prerendered from it, and this one route gives them up - a subscription page that pays about a
 * second so other routes can save a round trip is not a trade worth keeping.
 *
 * Scope ONLY what was measured. The other routes are still being A/B'd on the board's instrument, and
 * this mode exists so the scope can be widened or withdrawn on numbers rather than on argument.
 * Exit 0 stripped or nothing to strip, 3 could not run or could not finish the job. */
const stripIdx = process.argv.indexOf('--strip');
if (stripIdx > -1) {
  const target = process.argv[stripIdx + 1];
  if (!target) {
    console.error('preload-fonts: --strip needs a file');
    process.exit(3);
  }
  let page;
  try {
    page = fs.readFileSync(target, 'utf8');
  } catch (e) {
    console.error(`preload-fonts: NOT-RUN - cannot read ${target}: ${e.message}`);
    process.exit(3);
  }
  const pattern = /[ \t]*<link[^>]*rel="preload"[^>]*as="font"[^>]*>[ \t]*\r?\n?/g;
  const found = (page.match(pattern) || []).length;
  const out = page.replace(pattern, '');
  const left = (out.match(/as="font"/g) || []).length;
  if (left !== 0) {
    console.error(`preload-fonts: NOT-RUN - ${target} still names ${left} font preload(s) after the strip`);
    process.exit(3);
  }
  if (!found) {
    console.log(`preload-fonts: ${target} carried no font preload to strip`);
    process.exit(0);
  }
  fs.writeFileSync(target, out);
  console.log(`preload-fonts: stripped ${found} font preload(s) from ${target} (see the note above)`);
  process.exit(0);
}

const distArg = (() => {
  const i = process.argv.indexOf('--dist');
  return i > -1 ? process.argv[i + 1] : 'dist';
})();
const htmlPath = path.join(distArg, 'index.html');
const notRun = (why) => {
  console.error(`preload-fonts: NOT-RUN - ${why}`);
  console.error('  nothing was injected, so this is not a statement that the fonts are preloaded');
  process.exit(3);
};
if (!fs.existsSync(htmlPath)) notRun(`no ${htmlPath}`);
const html = fs.readFileSync(htmlPath, 'utf8');
const cssHref = /<link[^>]*rel="stylesheet"[^>]*href="([^"]+\.css)"/.exec(html)?.[1] || /<link[^>]*href="([^"]+\.css)"[^>]*rel="stylesheet"/.exec(html)?.[1];
if (!cssHref) notRun('the document links no stylesheet, so the font faces cannot be found');
const cssPath = findAsset(distArg, cssHref);
if (!cssPath) notRun(`the stylesheet ${cssHref} is not in ${distArg} (looked for it there and in its assets/)`);
const faces = latinFaces(fs.readFileSync(cssPath, 'utf8'));
if (!faces.length) notRun(`no @font-face in ${cssHref} declares a latin unicode-range (${LATIN})`);
const absent = faces.filter((f) => !findAsset(distArg, f.url));
if (absent.length) notRun(`the stylesheet names ${absent.map((f) => f.url).join(', ')} but the file is not in ${distArg}`);
const out = inject(html, faces);
if (out.html === null) notRun(out.why);
if (!out.added.length) {
  console.log(`preload-fonts: ${faces.length} latin face(s) already preloaded (${faces.map((f) => f.family).join(', ')})`);
  process.exit(0);
}
fs.writeFileSync(htmlPath, out.html);
console.log(`preload-fonts: preloaded ${out.added.length} latin face(s) before the stylesheet: ${faces.map((f) => `${f.family} ${path.basename(f.url)}`).join(', ')}`);
