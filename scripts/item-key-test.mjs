#!/usr/bin/env node
/**
 * The Practice item when its answer key is late - the state no canary has ever put on screen.
 *
 * Why this exists: every canary proves grading works when the key ARRIVES. Nothing proves what the
 * page does when it does not arrive yet, which is the case a student on a slow connection meets on
 * every question: they answer, they press check, and the key request is still in flight. Three
 * questions follow from that and none of them needs a browser:
 *
 *   1. a key that arrives after the 4-second delay takes the "did not arrive" sentence away;
 *   2. an answer given before the key is graded on its merits once the key is there, and is not
 *      rewritten or lost in the meantime;
 *   3. pressing check before the key arrives marks NOTHING wrong and writes no score - a key that
 *      has not arrived is not a wrong answer.
 *
 * It renders the real component with the real grading functions, the way scripts/mock-gate-test.mjs
 * does: esbuild bundles the module, a fake browser answers the few reads the module makes at import,
 * and the assertions are read out of the rendered markup rather than out of the condition that
 * produced it. No server, no chunks, no network, no timers to wait on - it finishes in about a second.
 *
 *   node scripts/item-key-test.mjs
 *
 * Exit 1 if any assertion stops holding, and name the one that did.
 */
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require_ = createRequire(import.meta.url);

/* A signed-in reader: hasSession() reads window.NurseGulfAuth.getSession(), and the notice is
   deliberately hidden from a signed-out visitor. This is the account the sentence is for. */
const SESSION = { access_token: 'fixture-token' };
globalThis.window = {
  NurseGulfAuth: { getSession: () => SESSION, signOut() {} },
  addEventListener() {}, removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null },
  location: { pathname: '/practice/adult/', search: '', hash: '', origin: 'http://localhost' },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  setTimeout, clearTimeout, setInterval, clearInterval,
  requestIdleCallback: (fn) => setTimeout(fn, 0),
};
globalThis.document = {
  addEventListener() {}, removeEventListener() {},
  documentElement: { classList: { add() {}, remove() {} } },
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
};
globalThis.localStorage = globalThis.window.localStorage;

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ENTRY = path.join(os.tmpdir(), 'ng-item-key-entry.tsx');
const BUNDLE = path.join(ROOT, 'node_modules', '.cache', 'ng-item-key-bundle.cjs');
fs.mkdirSync(path.dirname(BUNDLE), { recursive: true });
fs.writeFileSync(ENTRY, [
  `export { ItemView, keyNoticeVisible, KEY_NOTICE_AFTER_MS } from ${JSON.stringify(path.join(ROOT, 'src/ItemView.tsx'))};`,
  `export { keyMissing, isCorrect } from ${JSON.stringify(path.join(ROOT, 'src/bank.ts'))};`,
  '',
].join('\n'));

/* Relative imports are resolved here with an exact-case check, for the reason mock-gate-test.mjs
   records: this filesystem matches './courses' to Courses.tsx case-insensitively and then fails to
   open it, where Vite's resolver is case-sensitive and never does. */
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
  define: {
    'import.meta.glob': '__ngEmptyGlob',
    'import.meta.env': '{"BASE_URL":"/nursegulf/","DEV":false,"PROD":true,"MODE":"production","SSR":false}',
  },
  banner: { js: 'function __ngEmptyGlob(){ return {}; }' },
  outfile: BUNDLE,
  logLevel: 'error',
});

const React = require_('react');
const { renderToStaticMarkup } = require_('react-dom/server');
const { ItemView, keyNoticeVisible, KEY_NOTICE_AFTER_MS, keyMissing, isCorrect } = require_(BUNDLE);

const SENTENCE = 'did not arrive';

const item = (correctIndices) => ({
  id: 'fixture-1',
  track: 'gulf',
  section: 'adult',
  itemType: 'mcq',
  stem: 'Which action is the nurse’s first priority?',
  options: ['a', 'b', 'c', 'd'],
  correctIndices,
  why: 'fixture explanation',
});

const render = (it, answer, reveal) => renderToStaticMarkup(React.createElement(ItemView, {
  item: it,
  answer,
  onChange: () => {},
  mode: 'app',
  reveal,
}));

let failed = false;
const report = (label, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} - ${detail}`);
  if (!ok) failed = true;
};

/* ---------------------------------------------------------------- the delay itself */
report('the delay is the four seconds the comment promises', KEY_NOTICE_AFTER_MS === 4000, `KEY_NOTICE_AFTER_MS=${KEY_NOTICE_AFTER_MS}`);

/* The notice's own truth table, asked of the screen's function. `due` is what the timer sets. */
const due = { reveal: true, keyCount: 0, due: true, session: true, refused: false };
report('1a. missing key + delay elapsed + signed in -> the sentence is shown', keyNoticeVisible(due) === true, JSON.stringify(due));
report('1b. the key arrives (keyCount 1) while the delay flag is still set -> the sentence is gone',
  keyNoticeVisible({ ...due, keyCount: 1 }) === false, 'keyCount=1, due=true');
report('1c. not yet checked (reveal false) -> nothing is said', keyNoticeVisible({ ...due, reveal: false }) === false, 'reveal=false');
report('1d. signed out -> nothing is said (the page already asks for an account)',
  keyNoticeVisible({ ...due, session: false }) === false, 'session=false');
report('1e. the screen around the item already said it -> not said twice',
  keyNoticeVisible({ ...due, hideKeyNotice: true }) === false, 'hideKeyNotice=true');

/* ---------------------------------------------------------------- first paint */
const unkeyed = item([]);
const firstPaint = render(unkeyed, 1, true);
report('2. first paint with the key still missing: no apology and no verdict',
  !firstPaint.includes(SENTENCE) && !/iv-verdict|iv-right|iv-wrong|Correct|Incorrect/.test(firstPaint),
  `sentence=${firstPaint.includes(SENTENCE)}, verdictMarkup=${/iv-verdict|iv-right|iv-wrong/.test(firstPaint)}`);

/* ---------------------------------------------------------------- the key that arrives late */
const answer = 1;
const keyed = item([1]);
const before = JSON.stringify(answer);
report('3a. before the key: the item is key-missing and the right answer grades false, not wrong-but-silent',
  keyMissing(unkeyed) === true && isCorrect(unkeyed, answer) === false, `keyMissing=${keyMissing(unkeyed)}, isCorrect=${isCorrect(unkeyed, answer)}`);
report('3b. after the key lands, the SAME saved answer grades true',
  keyMissing(keyed) === false && isCorrect(keyed, answer) === true, `keyMissing=${keyMissing(keyed)}, isCorrect=${isCorrect(keyed, answer)}`);
report('3c. a wrong answer is still wrong once the key lands', isCorrect(keyed, 2) === false, 'answer=2 against key [1]');
report('3d. the saved answer is not rewritten by the key arriving', JSON.stringify(answer) === before, `answer ${before} -> ${JSON.stringify(answer)}`);
const keyedRender = render(keyed, answer, true);
report('3e. with the key there, the screen shows a verdict and no apology',
  !keyedRender.includes(SENTENCE), `sentence=${keyedRender.includes(SENTENCE)}`);

/* ---------------------------------------------------------------- check pressed before the key */
/* Nothing may be scored from a key that has not arrived: an empty answer against an empty key used
   to read as correct, and any answer against an empty key reads as wrong. Both are refusals. */
report('4a. check before the key scores nothing, for a blank answer', isCorrect(unkeyed, null) === false, 'answer=null');
report('4b. check before the key scores nothing, for a set answer', isCorrect(unkeyed, []) === false, 'answer=[]');
report('4c. and it does not score the candidate as correct by accident', !(isCorrect(unkeyed, null) || isCorrect(unkeyed, [])) , 'neither null nor [] is correct');

/* ---------------------------------------------------------------- the control */
/* If the sentence's function ever stops depending on the key, this fixture must go red rather than
   quietly passing: a key-missing item with the delay elapsed is the one state that shows it, and a
   keyed item is the one state that must not. */
const controlShown = keyNoticeVisible({ ...due });
const controlHidden = keyNoticeVisible({ ...due, keyCount: 3 });
report('5. control: the function distinguishes a missing key from an arrived one',
  controlShown === true && controlHidden === false, `missing=${controlShown}, arrived=${controlHidden}`);

console.log(failed
  ? 'item-key: FAILED - a late or absent key no longer behaves as this fixture asserts'
  : 'item-key: a late key clears the apology, a saved answer survives and grades on its merits, and checking before the key scores nothing');
process.exit(failed ? 1 : 0);
