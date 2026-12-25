#!/usr/bin/env node
/**
 * The mock page's "not enough items" gate, exercised on the component itself.
 *
 * Why this exists: on 17 December the gate was checked twice with browser fixtures and both were
 * incoherent. The served bank/index.json carries counts and totals but no items - the questions live
 * in twelve compiled chunks the page loads after first paint - so a manifest edited to claim a
 * small bank is contradicted by the chunks, and the gate never fires. The only honest way to put a
 * small bank in front of this component is to hand it one, which is what this does: no build, no
 * chunks, no server, two renders.
 *
 *   node scripts/mock-gate-test.mjs
 *
 * Exit 1 if either render disagrees with what the gate is for: a set the bank cannot fill is
 * disabled with its reason, and a set it can fill is enabled.
 */
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require_ = createRequire(import.meta.url);

/* A component that reads the browser at first render needs just enough of one. Nothing here stands
   in for a behaviour under test: the gate is arithmetic over props. */
globalThis.window = {
  addEventListener() {}, removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  location: { pathname: '/mock/', search: '', hash: '', origin: 'http://localhost' },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  setTimeout, clearTimeout, setInterval, clearInterval,
};
globalThis.document = {
  addEventListener() {}, removeEventListener() {},
  documentElement: { classList: { add() {}, remove() {} } },
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
};
globalThis.localStorage = globalThis.window.localStorage;

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ENTRY = path.join(os.tmpdir(), 'ng-mock-gate-entry.tsx');
const BUNDLE = path.join(ROOT, 'node_modules', '.cache', 'ng-mock-gate-bundle.cjs');
fs.mkdirSync(path.dirname(BUNDLE), { recursive: true });
fs.writeFileSync(ENTRY, `export { Mock } from ${JSON.stringify(path.join(ROOT, 'src/App.tsx'))};\n`);

/* Relative imports are resolved here with an exact-case check. On this filesystem esbuild will match
   './courses' to src/Courses.tsx case-insensitively when it looks for a .tsx, then fail to open the
   file under the spelling it was asked for - and src/courses.ts is what the app means. Vite's own
   resolver is case-sensitive and never does this, which is why the site builds and only a harness
   bundling the app trips on it. Preferring the exact case, and .ts before .tsx, matches what the
   TypeScript and Vite resolvers do. */
const exactCase = {
  name: 'exact-case',
  setup(b) {
    b.onResolve({ filter: /^\.\.?\// }, (args) => {
      if (args.kind === 'entry-point') return null;
      const base = path.resolve(args.resolveDir, args.path);
      for (const ext of ['', '.ts', '.tsx', '.js', '.jsx', '.json']) {
        const p = base + ext;
        if (!fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
        if (fs.readdirSync(path.dirname(p)).includes(path.basename(p))) return { path: p };
      }
      return null;
    });
  },
};

await build({
  entryPoints: [ENTRY],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/server'],
  loader: { '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl', '.woff2': 'dataurl' },
  resolveExtensions: ['.tsx', '.ts', '.jsx', '.js', '.json'],
  plugins: [exactCase],
  /* import.meta.glob is Vite's, and src/bank.ts uses it to reach the compiled batch modules. This
     harness never loads a batch: it hands the component its bank. An empty glob is the whole shim,
     and it is here rather than in the app because the app is correct on the build that runs it. */
  define: {
    'import.meta.glob': '__ngEmptyGlob',
    /* Vite's env object, at the values a production build would carry. */
    'import.meta.env': '{"BASE_URL":"/nursegulf/","DEV":false,"PROD":true,"MODE":"production","SSR":false}',
  },
  banner: { js: 'function __ngEmptyGlob(){ return {}; }' },
  outfile: BUNDLE,
  logLevel: 'error',
});

const React = require_('react');
const { renderToStaticMarkup } = require_('react-dom/server');
const { Mock } = require_(BUNDLE);

const gulfItems = (n) => Array.from({ length: n }, (_, i) => ({
  id: 'g' + i,
  track: 'gulf',
  section: i % 2 ? 'adult' : 'fundamentals',
  itemType: 'mcq',
  options: ['a', 'b', 'c', 'd'],
  correctIndices: [],
}));

const bankOf = (size) => ({
  items: gulfItems(size),
  cases: [],
  counts: { gulf: { adult: Math.ceil(size / 2), fundamentals: Math.floor(size / 2) } },
  totals: { gulf: size },
  standalone: { gulf: size },
  casesByTrack: {},
  collections: {},
});

const countsOf = (size) => new Map([['adult', Math.ceil(size / 2)], ['fundamentals', Math.floor(size / 2)]]);

const render = (size) => renderToStaticMarkup(React.createElement(Mock, {
  bank: bankOf(size),
  track: 'gulf',
  startExam: () => {},
  go: () => {},
  counts: countsOf(size),
  resume: null,
  resumeExam: () => {},
}));

/* One card per <div class="topic">: its badge, whether its button is disabled, and the note under
   it. Read from the rendered markup, not from the condition that produced it. */
function cards(html) {
  const out = [];
  const parts = html.split('<div class="topic"').slice(1);
  for (const p of parts) {
    const chunk = p.split('<div class="topic"')[0];
    const title = (chunk.match(/<h[23]>([^<]*)<\/h[23]>/) || [])[1] || '?';
    const badge = (chunk.match(/<span class="tag">([^<]*)<\/span>/) || [])[1] || '';
    const button = (chunk.match(/<button[^>]*>/) || [])[0] || '';
    const notes = [...chunk.matchAll(/<p class="note">([\s\S]*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
    out.push({
      title,
      badge: badge.replace(/<!-- -->/g, '').trim(),
      disabled: /\sdisabled(=|\s|>)/.test(button),
      notes,
    });
  }
  return out;
}

const find = (list, name) => list.find((c) => c.title.toLowerCase().includes(name));

let failed = false;
const report = (label, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} - ${detail}`);
  if (!ok) failed = true;
};

/* 1. a bank that cannot fill the 200-item simulation */
const smallHtml = render(40);
if (process.env.DUMP) console.log(smallHtml.slice(0, 1200));
const small = cards(smallHtml);
const smallFull = find(small, 'full simulation');
const smallQuick = find(small, 'quick mock');
report('small bank: full simulation disabled', !!smallFull && smallFull.disabled,
  smallFull ? `button disabled=${smallFull.disabled}, badge "${smallFull.badge}", notes ${JSON.stringify(smallFull.notes)}` : 'card not rendered');
report('small bank: the reason names the size it needs and the size it has',
  !!smallFull && smallFull.notes.some((n) => /needs 200 items/.test(n) && /holds 40/.test(n)),
  smallFull ? JSON.stringify(smallFull.notes) : 'card not rendered');
report('small bank: quick mock still enabled', !!smallQuick && !smallQuick.disabled,
  smallQuick ? `button disabled=${smallQuick.disabled}, badge "${smallQuick.badge}"` : 'card not rendered');

/* 2. a bank that can fill it */
const big = cards(render(1581));
const bigFull = find(big, 'full simulation');
report('large bank: full simulation enabled', !!bigFull && !bigFull.disabled,
  bigFull ? `button disabled=${bigFull.disabled}, badge "${bigFull.badge}", notes ${JSON.stringify(bigFull.notes)}` : 'card not rendered');

/* 3. the fixture deploy tried to build and could not: a manifest that claims a small bank while the
   chunks hold a large one. Nothing in production looks like this, and the render says which source
   the gate trusts - the manifest, which is what the reader was promised. */
const mismatched = { ...bankOf(1581), totals: { gulf: 40 }, standalone: { gulf: 40 } };
const mixed = cards(renderToStaticMarkup(React.createElement(Mock, {
  bank: mismatched, track: 'gulf', startExam: () => {}, go: () => {}, counts: countsOf(40), resume: null, resumeExam: () => {},
})));
const mixedFull = find(mixed, 'full simulation');
report('manifest 40 / chunks 1581: the manifest wins, so the set is disabled', !!mixedFull && mixedFull.disabled,
  mixedFull ? `button disabled=${mixedFull.disabled}, notes ${JSON.stringify(mixedFull.notes)}` : 'card not rendered');

console.log(failed ? 'mock-gate: FAILED' : 'mock-gate: the gate fires on a bank that is too small and stays out of the way of one that is not');
process.exit(failed ? 1 : 0);
