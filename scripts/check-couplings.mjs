#!/usr/bin/env node
/* Coupling canary.

   The site (src/, built to main) and the account layer (public/auth/) talk
   through constants that live in two different files: a storage key, a loader
   list, a set of class names, a global API. None of those joins throws when it
   breaks - the site keeps working and quietly stops syncing, or quietly stops
   gating. This script is the alarm.

   IT RUNS IN THE BUILD. `npm run build:site` calls it as the second step, because it is
   deterministic and needs no network, no database and no browser - it reads src/ and
   public/auth/ as text. Until 24 December 2026 this file said "run it in the build" and the
   build did not: it was in neither chain and nothing invoked it, which is the same shape as a
   check that reports green because nothing ran it. By hand:
     node scripts/check-couplings.mjs

   Exit 0: every join still lines up. Exit 1: a join drifted, with the two
   files named so the fix is obvious. No network, no database, no browser. */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const LIVE_ONLY = process.argv.includes('--live');
const failures = [];
const notes = [];
const fail = (what, detail) => failures.push({ what, detail });

const auth = read('public/auth/ng-auth.js');
const footer = read('src/SiteFooter.tsx');
const css = read('public/auth/ng-auth.css');
const html = read('index.html');
const app = read('src/App.tsx');
const style = read('src/style.css');

/* ------------------------------------------------------------ loader arming

   The files can all be present and valid while the loader is never reached -
   the gate was correct in the branch and inert on the live site for a whole
   evening because the idle call sat behind a signed-in check, and a new
   visitor never has a session. Files cannot show that; running the inline
   script can.

   This executes the page's own inline loader in a stub DOM with empty
   storage, exactly as a stranger would, and asks whether it asks for any
   auth/ file. No browser, no network: about 5ms. It proves the inline script's
   own logic, not the whole page, so it is one check, not a guarantee. */
async function loaderArmed(htmlText, storedKeys = []) {
  const inline = [...htmlText.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .find((s) => s.includes('__ngLoadAuth'));
  if (!inline) return { reached: null, reason: 'no inline script defines __ngLoadAuth' };

  const appended = [];
  const listeners = {};
  const head = { appendChild(node) { if (node) appended.push(node.src || node.href || node.tag || ''); } };
  const makeEl = (tag) => ({ tag, src: '', href: '', rel: '', setAttribute() {} });
  const doc = {
    readyState: 'complete',
    head,
    createElement: makeEl,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
  };
  const store = {
    length: storedKeys.length,
    key: (i) => (i < storedKeys.length ? storedKeys[i] : null),
    getItem: () => null,
    setItem() {},
    removeItem() {},
  };
  const win = {
    document: doc,
    localStorage: store,
    requestIdleCallback: (fn) => { fn(); return 1; },
    setTimeout: (fn) => { fn(); return 1; },
    addEventListener() {},
    console: { warn() {}, log() {} },
  };
  win.window = win;
  const sandbox = { window: win, document: doc, localStorage: store, requestIdleCallback: win.requestIdleCallback, setTimeout: win.setTimeout, Promise, console: win.console, MouseEvent: function () {} };
  vm.createContext(sandbox);
  vm.runInContext(inline, sandbox, { timeout: 2000 });

  const armed = () => appended.some((u) => String(u).includes('auth/'));
  const viaLoad = armed();

  let viaClick = false;
  if (!viaLoad) {
    const hit = { disabled: false, dispatchEvent() { viaClick = true; } };
    const target = { closest: (sel) => (String(sel).indexOf('ng-root') > -1 ? null : hit) };
    const ev = { type: 'click', target, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, __ngReplay: false };
    for (const fn of listeners.click || []) {
      try { fn(ev); } catch (e) { /* a stub cannot satisfy every page */ }
    }
    await new Promise((r) => setTimeout(r, 30));
  }
  return { reached: viaLoad || armed(), viaLoad, viaClick, appended, reason: '' };
}

/* 1. The loader list. Every file index.html asks for must exist. A missing one
      is a silent 404: the page keeps working and the feature never appears. */
const srcsMatch = html.match(/var srcs = \[([^\]]*)\]/);
if (!srcsMatch) {
  fail('loader list', 'index.html has no "var srcs = [...]" array');
} else {
  const listed = [...srcsMatch[1].matchAll(/'([^']+)'/g)]
    .map((m) => m[1].replace(/^B \+ '/, '').replace(/^' \+ B \+ '/, ''))
    .map((p) => p.replace(/^'|'$/g, ''));
  for (const p of listed) {
    if (!existsSync(join(root, 'public', p))) fail('loader list', `index.html loads ${p} but public/${p} does not exist`);
  }
  notes.push(`loader lists ${listed.length} files, all present`);
}

/* 1b. The loader is actually reached by a visitor with no stored session.
      Files present and files loaded are different things. */
{
  const armed = await loaderArmed(html, []);
  if (armed.reached === null) {
    fail('loader arming', armed.reason);
  } else if (!armed.reached) {
    fail('loader arming', 'index.html never fetches the account bundle for a visitor with no stored session, so the gate never arms');
  } else {
    notes.push(armed.viaLoad ? 'the bundle loads on idle for a stranger' : 'the bundle is fetched on the first click, before the page can react');
  }
}

/* 2. The progress key. The app writes to localStorage under one key; the
      account layer mirrors that exact key. Rename one and sync carries
      nothing, with no error anywhere. */
/* The store key lives in src/progress.ts on current source; older trees had it
   in App.tsx. Look in both, and say which file it came from when it fails. */
const keyFile = ['src/progress.ts', 'src/App.tsx'].find((f) => existsSync(join(root, f)) && /STORE_KEY = '([^']+)'/.test(read(f)));
const appKey = keyFile ? read(keyFile).match(/STORE_KEY = '([^']+)'/) : null;
const authKey = auth.match(/var PROGRESS_KEY = '([^']+)'/);
if (!appKey) fail('progress key', 'neither src/progress.ts nor src/App.tsx defines STORE_KEY');
if (!authKey) fail('progress key', 'public/auth/ng-auth.js no longer defines PROGRESS_KEY');
if (appKey && authKey && appKey[1] !== authKey[1]) {
  fail('progress key', `${keyFile} writes "${appKey[1]}" but public/auth/ng-auth.js mirrors "${authKey[1]}"`);
} else if (appKey && authKey) {
  notes.push(`progress key is ${appKey[1]} on both sides`);
}

/* 3. The write path. The account layer only sees the app's writes because it
      wraps localStorage.setItem. If the app stops writing through
      localStorage, the wrapper never fires. */
if (!/localStorage\.setItem\(/.test(app)) {
  fail('progress write path', 'src/App.tsx no longer calls localStorage.setItem; the sync wrapper cannot see the app\'s writes');
}
if (!/localStorage\.setItem = function/.test(auth)) {
  fail('progress write path', 'public/auth/ng-auth.js no longer wraps localStorage.setItem; nothing queues a push');
}
if (!/queuePush\(\)/.test(auth)) {
  fail('progress write path', 'public/auth/ng-auth.js has the wrapper but never calls queuePush()');
}

/* 4. The gate's exempt list. A control that must work signed out has to be in
      OWN_UI. Two kinds of class live there and they are checked differently:
      the account layer's own classes must be defined in the account stylesheet,
      and a class that belongs to the site must be emitted by the component that
      owns it. Asserting that a site class is defined in the account stylesheet
      asserts nothing: .foot is the site footer's class, it lives in style.css,
      and it was never in ng-auth.css. The drift worth catching is a rename in
      the component, because that stops the exemption matching and puts the
      footer's Privacy and Credits links behind a sign-up wall. */
const SITE_EMITTED = { foot: 'src/SiteFooter.tsx' };
const own = auth.match(/var OWN_UI = '([^']+)'/);
if (!own) {
  fail('gate exempt list', 'public/auth/ng-auth.js no longer defines OWN_UI');
} else {
  for (const cls of own[1].split(',').map((s) => s.trim()).filter((s) => s.startsWith('.'))) {
    const name = cls.slice(1);
    const emitter = SITE_EMITTED[name];
    if (emitter) {
      /* className="foot", or className={'foot'} */
      const emitted = new RegExp('className=[{"\']' + name + '["\'}]');
      if (!emitted.test(footer)) fail('gate exempt list', `OWN_UI names ${cls} but ${emitter} no longer emits it, so the exemption matches nothing`);
    } else if (!css.includes('.' + name)) {
      fail('gate exempt list', `OWN_UI names ${cls} but public/auth/ng-auth.css does not define it`);
    }
  }
  notes.push(`gate exempts ${own[1].split(',').length} selectors`);
}

/* 5. The account chip. The app hides it during an exam by class name. Rename
      the chip and the rule goes dead: it floats over a live exam. */
const chipRule = style.match(/body\.exam-live \.([\w-]+)/);
if (chipRule && !css.includes('.' + chipRule[1])) {
  fail('exam chip', `src/style.css hides .${chipRule[1]} during an exam but public/auth/ng-auth.css does not define it`);
} else if (chipRule) {
  notes.push(`exam hide rule targets .${chipRule[1]}, which the account layer defines`);
}

/* 6. The public API. Every method the app calls has to be exported. A renamed
      method is a button that does nothing, with no error. */
const exported = auth.match(/window\.NurseGulfAuth = \{([\s\S]*?)\n  \};/);
if (!exported) {
  fail('public API', 'public/auth/ng-auth.js no longer publishes window.NurseGulfAuth');
} else {
  const called = [...app.matchAll(/\ba\.(\w+)\(/g)].map((m) => m[1]);
  const loadCalled = /window as any\)\.__ngLoadAuth/.test(app);
  if (loadCalled && !/window\.__ngLoadAuth = function/.test(html)) {
    fail('public API', 'src/App.tsx calls window.__ngLoadAuth but index.html does not define it');
  }
  for (const name of new Set(called)) {
    if (!new RegExp('\\b' + name + ':').test(exported[1])) {
      fail('public API', `src/App.tsx calls NurseGulfAuth.${name}() but it is not exported`);
    }
  }
  notes.push(`app calls ${[...new Set(called)].join(', ')} on the exported API`);
}

/* 7. Class collisions. The account layer uses a global ng- namespace that the
      app also uses. Check the app's own stylesheets here; the deployed build
      can carry classes this tree does not have, so this is a warning, not a
      pass.

      One allowance: the app is allowed to reach into an account-layer class
      from a body state rule that only hides it, such as
      body.exam-live .ng-user{display:none!important}. That is cooperation, not
      a collision, and it is listed in COUPLINGS.md. Anything that styles the
      element itself is a collision. */
const appCssFiles = ['src/style.css', 'src/exam.css', 'src/nclex.css', 'src/pathways.css', 'src/snle.css', 'src/motion.css']
  .filter((p) => existsSync(join(root, p)));
const appCss = appCssFiles.map(read).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const mine = new Set([...css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
const appRules = [...appCss.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2].trim() }));
const cooperation = [];
for (const c of mine) {
  for (const rule of appRules) {
    if (!rule.body) continue;
    const owns = rule.sel.split(',').some((part) => {
      const last = part.trim().split(/\s+/).pop() || '';
      return last === '.' + c || last.startsWith('.' + c + ':') || last.startsWith('.' + c + '[');
    });
    if (!owns) continue;
    const stateOnly = /^body\.[\w-]+\s/.test(rule.sel) && /^display:\s*none\s*!important;?$/.test(rule.body.replace(/\s+/g, ' '));
    if (stateOnly) { cooperation.push(`${rule.sel.replace(/\s+/g, ' ')} -> .${c}`); continue; }
    fail('class namespace', `.${c} is styled by the app (${appCssFiles.find((f) => read(f).includes('.' + c)) || 'src'}) and defined by public/auth/ng-auth.css`);
  }
}
for (const c of cooperation) notes.push('app reaches into the account layer on purpose: ' + c);

/* 8. Tables and functions the account layer calls. The browser reaches the
      database through .from('...') and .rpc('...'). A table with no migration in
      the repository has policies nobody can read, while the privacy page still
      promises them - that is exactly how profiles was queried by
      public/auth/ng-auth.js and defined in no migration at all. */
if (existsSync(join(root, 'supabase/migrations'))) {
  const migrations = readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql'));
  const sql = migrations.map((f) => read('supabase/migrations/' + f)).join('\n');
  const tables = [...new Set([...auth.matchAll(/\.from\('([a-z_]+)'\)/g)].map((m) => m[1]))];
  const rpcs = [...new Set([...auth.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1]))];
  for (const t of tables) {
    if (!new RegExp('\\bpublic\\.' + t + '\\b').test(sql)) {
      fail('database schema', `public/auth/ng-auth.js queries ${t} but no file in supabase/migrations defines public.${t}`);
    }
  }
  for (const fn of rpcs) {
    if (!new RegExp('function public\\.' + fn + '\\b').test(sql)) {
      fail('database schema', `public/auth/ng-auth.js calls ${fn}() but no file in supabase/migrations defines public.${fn}`);
    }
  }
  notes.push(`account layer touches ${tables.length} tables and ${rpcs.length} functions, all defined in supabase/migrations`);
}

/* Report. In --live mode the tree is not what is being checked, so the static
   findings are held back; the live section below reports and exits. */
if (!LIVE_ONLY) {
  if (failures.length) {
    console.error('coupling canary: FAILED\n');
    for (const f of failures) console.error(`  [${f.what}] ${f.detail}`);
    console.error('');
    process.exit(1);
  }
  console.log('coupling canary: ok');
  for (const n of notes) console.log('  ' + n);
}

/* ------------------------------------------------------------------ live mode
   node scripts/check-couplings.mjs --live [baseUrl]

   Same joins, checked against the files the site actually serves instead of
   the tree. Zero writes, no account, no database: it only fetches. Run this on
   the ten-minute check and in the build. */
if (process.argv.includes('--live')) {
  const base = (process.argv[process.argv.indexOf('--live') + 1] || 'https://apdullah111.github.io/nursegulf/').replace(/\/?$/, '/');
  const live = [];
  const get = async (u) => {
    const r = await fetch(u, { cache: 'no-store' });
    return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' };
  };
  const html = await get(base + 'index.html');
  if (!html.ok) { console.error(`coupling canary (live): cannot read ${base}index.html (${html.status})`); process.exit(1); }
  const listed = [...(html.text.match(/var srcs = \[([^\]]*)\]/) || [, ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  if (!listed.length) live.push({ what: 'loader list', detail: 'the served index.html has no var srcs array' });
  for (const p of listed) {
    const f = await get(base + p);
    if (!f.ok) live.push({ what: 'loader list', detail: `served index.html loads ${p} but ${base}${p} answers ${f.status}` });
  }
  /* 1b. The same question against the served page, as a stranger. */
  const servedArmed = await loaderArmed(html.text, []);
  if (servedArmed.reached === null) live.push({ what: 'loader arming', detail: servedArmed.reason });
  else if (!servedArmed.reached) live.push({ what: 'loader arming', detail: 'the served index.html never fetches the account bundle for a visitor with no stored session: the gate never arms on the live site' });
  else console.log(servedArmed.viaLoad ? '  live: the bundle loads on idle for a stranger' : '  live: the first click fetches the bundle before the page reacts');

  const servedAuth = await get(base + 'auth/ng-auth.js');
  const authText = servedAuth.text || '';
  const liveKey = (authText.match(/var PROGRESS_KEY = '([^']+)'/) || [])[1];
  if (!liveKey) live.push({ what: 'progress key', detail: 'the served ng-auth.js has no PROGRESS_KEY' });
  if (!/localStorage\.setItem = function/.test(authText)) live.push({ what: 'progress write path', detail: 'the served ng-auth.js does not wrap localStorage.setItem' });
  const bundleUrls = [...html.text.matchAll(/["']([^"']*\/assets\/[A-Za-z0-9._-]+\.js)["']/g)].map((m) => m[1]);
  let bundleKey = null;
  for (const u of bundleUrls.slice(0, 20)) {
    const b = await get(new URL(u, base).href);
    const k = (b.text.match(/['"]?(ng\.store\.[a-z0-9]+)['"]?/) || [])[1];
    if (k) { bundleKey = k; break; }
  }
  if (bundleKey && liveKey && bundleKey !== liveKey) {
    live.push({ what: 'progress key', detail: `the deployed app writes "${bundleKey}" but the deployed account layer mirrors "${liveKey}"` });
  }
  if (!bundleKey) live.push({ what: 'progress key', detail: 'could not find the app store key in the served bundles' });

  if (live.length) {
    console.error('coupling canary (live): FAILED\n');
    for (const f of live) console.error(`  [${f.what}] ${f.detail}`);
    process.exit(1);
  }
  console.log(`coupling canary (live): ok - ${listed.length} auth files serve, progress key ${liveKey} on both sides`);
  process.exit(0);
}
