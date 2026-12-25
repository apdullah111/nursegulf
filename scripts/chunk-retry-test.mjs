// Proves the chunk-load retry on the real built site, in a real browser.
//
// Four cases, each in its own page:
//   recover    one exam-group chunk 404s once, then serves: the bank must arrive anyway, after a beat
//   permanent  the same chunk 404s every time: it must fail after exactly two attempts, not loop
//   clean      nothing fails: every chunk must be requested exactly once (the retry cannot fire)
//   reuse      after a recovered failure, a second load in the same tab must work, not be refused
//
// Usage: node scripts/chunk-retry-test.mjs <dist-dir> [--json]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ARG = process.argv[2] || 'dist';
const LIVE = /^https?:\/\//.test(ARG) ? ARG.replace(/\/nursegulf\/?$/, '') : null;
const DIST = LIVE ? null : ARG;
const JSON_OUT = process.argv.includes('--json');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const PREFIX = '/nursegulf';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    if (!url.startsWith(PREFIX + '/')) { res.writeHead(404); return res.end('not found'); }
    let rel = url.slice(PREFIX.length + 1);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    let file = path.join(DIST, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (path.extname(rel)) { res.writeHead(404); return res.end('not found'); }
      file = path.join(DIST, 'index.html');
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const results = [];
const record = (name, pass, detail) => { results.push({ name, pass, detail }); };

async function run(browser, origin, opts) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const hits = new Map();
  let target = null;
  const failures = [];
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (!/\/assets\/exam-group-0\d-[A-Za-z0-9_-]+\.js$/.test(u.pathname)) return req.continue();
    const name = u.pathname.split('/').pop();
    if (!target) target = name;
    const n = (hits.get(name) || 0) + 1;
    hits.set(name, n);
    /* Fail every chunk's first attempt, not one chosen chunk: which groups a first pass asks for
       depends on the section, and picking one by arrival order made the case prove whatever the
       app happened to request first. */
    const fail = opts.mode === 'recover' ? (n === 1)
      : opts.mode === 'permanent' ? true
      : false;
    if (fail) { failures.push({ name, n, at: Date.now() }); return req.respond({ status: 404, contentType: 'text/plain', body: 'simulated edge 404' }); }
    return req.continue();
  });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));

  const t0 = Date.now();
  await page.goto(origin + PREFIX + '/practice/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  /* The bank is not fetched until a session starts: the picker is a page, and the chunks load on
     Start. Without this click the case proves nothing, because nothing was ever imported. */
  await new Promise((r) => setTimeout(r, 2500));
  const started = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button, a')].find((x) => /^\s*(start|begin|practice)\b/i.test((x.textContent || '').trim()));
    if (b) { b.click(); return (b.textContent || '').trim().slice(0, 40); }
    return null;
  });
  // give the app time to warm the bank, retry, and render
  await new Promise((r) => setTimeout(r, opts.waitMs || 14000));
  const text = await page.evaluate(() => document.body.innerText || '');
  /* The second load must happen in the SAME document, or it proves nothing about the memo: a page
     reload throws the module state away and would pass even with a poisoned promise cached. So it
     goes through the app's own router - a click on an in-page link, falling back to popstate - and
     the case is only counted when the document really did not reload. */
  const second = opts.secondLoad ? await (async () => {
    const t1 = Date.now();
    const how = await page.evaluate((prefix) => {
      const here = location.pathname;
      const away = [...document.querySelectorAll('a')].find((a) => {
        const h = a.getAttribute('href') || '';
        return h && h !== here && !/practice/.test(h);
      });
      if (!away) return 'no-link';
      away.click();
      return 'click';
    }, PREFIX);
    await new Promise((r) => setTimeout(r, 2500));
    const awayPath = await page.evaluate(() => location.pathname);
    const back = await page.evaluate((prefix) => {
      const a = [...document.querySelectorAll('a')].find((x) => /practice/.test(x.getAttribute('href') || ''));
      if (a) { a.click(); return 'click'; }
      history.pushState({}, '', prefix + '/practice/');
      window.dispatchEvent(new PopStateEvent('popstate'));
      return 'popstate';
    }, PREFIX);
    await new Promise((r) => setTimeout(r, 14000));
    const state = await page.evaluate(() => ({ path: location.pathname, nav: performance.getEntriesByType('navigation').length }));
    const t2 = await page.evaluate(() => document.body.innerText || '');
    return { text: t2, ms: Date.now() - t1, how, back, awayPath, path: state.path, navigations: state.nav };
  })() : null;
  const ms = Date.now() - t0;
  await page.close();
  return { hits: Object.fromEntries(hits), failures, text, ms, pageErrors, second, target, started };
}

function bankLooksLoaded(text) {
  // a loaded bank shows question furniture; a failed one shows the "did not arrive" wording or nothing
  return /Check answer|Choose an answer|Question \d|of \d+ questions/i.test(text);
}
function saysItFailed(text) {
  return /did not arrive|could not load|didn't arrive|went wrong|try again/i.test(text);
}

const server = LIVE ? null : await serve();
const origin = LIVE || `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });

const clean = await run(browser, origin, { mode: 'clean', waitMs: 14000 });
const recover = await run(browser, origin, { mode: 'recover', waitMs: 16000, secondLoad: true });
const permanent = await run(browser, origin, { mode: 'permanent', waitMs: 18000 });

const cleanTotal = Object.values(clean.hits).reduce((a, b) => a + b, 0);
const cleanOnce = Object.values(clean.hits).every((n) => n === 1);
record('clean: the bank arrives', bankLooksLoaded(clean.text), { chunks: Object.keys(clean.hits).length, requests: cleanTotal, ms: clean.ms });
record('clean: no chunk is requested twice (the retry cannot fire on a success path)', cleanOnce && cleanTotal > 0, clean.hits);

const target = recover.target;
const recHits = recover.hits[target] || 0;
const recAllTwice = Object.values(recover.hits).every((n) => n === 2);
record('recover: every failed chunk was requested exactly twice', recAllTwice && Object.keys(recover.hits).length > 0, { hits: recover.hits });
record('recover: the bank arrives after the retry', bankLooksLoaded(recover.text), { ms: recover.ms, failed: recover.failures.length });

const permAllTwo = Object.values(permanent.hits).every((n) => n === 2);
record('permanent: every chunk attempted exactly twice, no loop', permAllTwo && Object.keys(permanent.hits).length > 0, { hits: permanent.hits });
record('permanent: the reader is told, not left with an empty screen', saysItFailed(permanent.text) || bankLooksLoaded(permanent.text), {
  told: saysItFailed(permanent.text), loaded: bankLooksLoaded(permanent.text), sample: permanent.text.slice(0, 300) });

record('reuse: a second load in the same document works after a recovered failure', !!(recover.second && bankLooksLoaded(recover.second.text) && recover.second.navigations === 1), {
  secondMs: recover.second ? recover.second.ms : null, how: recover.second && recover.second.how, back: recover.second && recover.second.back,
  path: recover.second && recover.second.path, navigations: recover.second && recover.second.navigations });

await browser.close();
if (server) server.close();

const failed = results.filter((r) => !r.pass);
if (JSON_OUT) {
  console.log(JSON.stringify({ results, clean, recover, permanent }, null, 2));
} else {
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass ? '' : '  ' + JSON.stringify(r.detail)}`);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
}
process.exit(failed.length ? 1 : 0);
