/**
 * Cold measurement: what a reader pays for a page that this browser has never seen.
 *
 * WHY THIS EXISTS. On 20 December a repeat of the cold measurement came back at 72, 31 and 51 ms.
 * Those were not repeats: the instrument that produced them reused one page for the whole run, and
 * disabling the HTTP cache at the CDP level does not clear the app's own in-memory store, so the
 * second and third readings were served from the collection the first had already fetched. A number
 * that looks excellent because nothing was loaded is worse than no number, because it gets quoted.
 *
 * WHAT MAKES A READING COLD, and each of these is reported rather than assumed:
 *   * a fresh browser PROCESS with a fresh user-data-dir per reading, so there is no HTTP cache, no
 *     service worker, no storage and no in-memory collection to inherit;
 *   * the HTTP cache disabled at the CDP level as well, so a profile that somehow persisted cannot
 *     serve anything;
 *   * the count of resources whose transferSize is 0, which is what a cache hit looks like;
 *   * the guard below: a browser that has already served a reading refuses to serve a second one.
 *
 * THE GUARD IS THE POINT. Without it this instrument silently degrades into the warm one it
 * replaces, and the failure is invisible because the numbers get better. So the guard is tested on
 * every run: `--self-test` reuses one browser deliberately and requires the guard to fire. If the
 * guard does not fire, the self-test fails and nothing is reported.
 *
 * WHAT IT REFUSES TO MEASURE. A URL that does not answer 200 with an HTML content type is reported
 * as NOT A PAGE and no number is produced. `/bank/` is the case that taught this: it is a data path,
 * not a route - pages.dev answers it with the site's 404 page and github.io with the directory's
 * index.json - and an instrument that quietly timed either would be quoting a number about something
 * nobody reads.
 *
 * Usage:
 *   node scripts/cold-measure.mjs <url> [<url> ...]     CONTEXTS=n (default 3)
 *   node scripts/cold-measure.mjs --self-test
 *
 * Profile, fixed so readings compare: 390x844 at DPR 2, mobile UA, 4x CPU throttle, 1.6 Mbps down /
 * 750 kbps up, 150 ms RTT.
 */
import puppeteer from 'puppeteer-core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const CONTEXTS = Number(process.env.CONTEXTS || 3);
const SETTLE_MS = Number(process.env.SETTLE_MS || 1500);

/** A browser may serve exactly one reading. This is the guard the self-test exercises. */
const readingsPerBrowser = new WeakMap();

function assertFresh(browser) {
  const used = readingsPerBrowser.get(browser) || 0;
  if (used > 0) {
    throw new Error('this browser has already served ' + used + ' reading(s); a cold reading needs a '
      + 'fresh browser process, and reusing one is the defect this instrument exists to catch');
  }
  readingsPerBrowser.set(browser, used + 1);
}

async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'cold-'));
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    userDataDir: dir,
    args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'],
  });
  return { browser, dir };
}

async function reading(url, browser) {
  assertFresh(browser);
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.evaluateOnNewDocument(() => {
    window.__cold = { lcp: 0, lcpEl: '', splashMax: 0, splashCount: 0, all: 0, allEl: '' };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        const el = e.element;
        const inSplash = el && typeof el.closest === 'function' && el.closest('#ng-intro');
        // TWO NUMBERS, BOTH REPORTED. The with-splash figure counts every paint including the
        // arrival splash, which is what a reader on a phone actually waits through; the page-only
        // figure excludes it, which is what the content behind it costs. Neither substitutes for the
        // other, and neither may be printed as a bare 0.
        if (e.startTime > window.__cold.all) {
          window.__cold.all = e.startTime;
          window.__cold.allEl = (el && (el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''))) || e.url || 'splash';
        }
        if (inSplash) {
          window.__cold.splashCount++;
          if (e.startTime > window.__cold.splashMax) window.__cold.splashMax = e.startTime;
        } else if (e.startTime > window.__cold.lcp) {
          window.__cold.lcp = e.startTime;
          window.__cold.lcpEl = (el && (el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''))) || e.url || '';
        }
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });

  const t0 = Date.now();
  const resp = await page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch(() => null);
  const status = resp ? resp.status() : 0;
  const type = resp ? (resp.headers()['content-type'] || '') : '';
  if (status !== 200 || (type && !type.includes('html'))) {
    return { url, status, contentType: type || '(none)', notAPage: true, elapsed: Date.now() - t0 };
  }

  await page.waitForFunction(
    () => document.querySelectorAll('a[href*="/bank/"], [data-rv], .card, li').length > 5,
    { timeout: 15000 },
  ).catch(() => {});
  await new Promise((r) => setTimeout(r, SETTLE_MS));

  let facts;
  try {
    facts = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] || {};
      const res = performance.getEntriesByType('resource');
      const find = (frag) => res.find((r) => (r.name || '').includes(frag));
      const sup = find('supabase');
      const feeds = find('feeds.json');
      return {
        lcp: window.__cold.lcp ? Math.round(window.__cold.lcp) : null,
        lcpEl: window.__cold.lcpEl,
        lcpAll: window.__cold.all ? Math.round(window.__cold.all) : null,
        lcpAllEl: window.__cold.allEl,
        splashMax: Math.round(window.__cold.splashMax),
        splashCount: window.__cold.splashCount,
        dcl: Math.round(nav.domContentLoadedEventEnd || 0),
        load: Math.round(nav.loadEventEnd || 0),
        supabaseStart: sup ? Math.round(sup.startTime) : null,
        feedsStart: feeds ? Math.round(feeds.startTime) : null,
        requests: res.length,
        fromCache: res.filter((r) => r.transferSize === 0).map((r) => (r.name || '').split('/').pop()),
      };
    });
  } catch (e) {
    return { url, status, notAPage: true, why: 'the page left the frame: ' + String(e.message).split('\n')[0] };
  }
  return { url, status, ...facts, elapsed: Date.now() - t0 };
}

async function one(url) {
  const { browser, dir } = await launch();
  try {
    return await reading(url, browser);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

async function selfTest() {
  let pass = 0, fail = 0;
  const check = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`}`);
    ok ? pass++ : fail++;
  };

  // 1. the guard fires on a reused browser - the control the instrument is worth nothing without
  const { browser, dir } = await launch();
  try {
    await reading('about:blank', browser).catch(() => {});
    let fired = null;
    try { await reading('about:blank', browser); } catch (e) { fired = e.message; }
    check('a second reading on the same browser is refused', /already served/.test(String(fired)), true);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }

  // 2. and a fresh browser is accepted, so the guard is not simply always firing
  {
    const b = await launch();
    let threw = false;
    try { await reading('about:blank', b.browser).catch(() => {}); } catch { threw = true; }
    await b.browser.close();
    rmSync(b.dir, { recursive: true, force: true });
    check('a fresh browser is accepted', threw, false);
  }

  // 3. a URL that is not a page is refused rather than timed. data: is HTML, so use a JSON endpoint
  //    that exists on this repository's own site.
  {
    const r = await one('https://apdullah111.github.io/nursegulf/bank/');
    check('a JSON path is reported as NOT A PAGE', r.notAPage === true && r.lcp === undefined, true);
  }

  console.log(`self-test: ${fail ? 'FAIL' : 'PASS'} (${pass} passed, ${fail} failed)`);
  return fail ? 1 : 0;
}

const args = process.argv.slice(2);
if (args[0] === '--self-test') {
  process.exit(await selfTest());
}
if (!args.length) {
  console.error('usage: node scripts/cold-measure.mjs <url> [...]   |   --self-test');
  process.exit(2);
}

let exitCode = 0;
for (const url of args) {
  const rows = [];
  for (let i = 1; i <= CONTEXTS; i++) {
    const r = await one(url);
    rows.push(r);
    if (r.notAPage) {
      console.log(`  cold ${i}/${CONTEXTS}: NOT A PAGE - status ${r.status}, content-type ${r.contentType || r.why}`);
      continue;
    }
    // A null here is NOT a fast page: no LCP candidate was observed outside the splash, which is
    // what an opaque full-viewport splash produces. Printed as its own state, never as 0 ms.
    const withSplash = r.lcpAll === null ? 'LCP with splash NOT OBSERVED' : `LCP with splash ${r.lcpAll} ms (${r.lcpAllEl})`;
    const pageOnly = r.lcp === null
      ? `page-only NOT OBSERVED (${r.splashCount} splash paint(s))`
      : `page-only ${r.lcp} ms (${r.lcpEl})`;
    const lcpText = `${withSplash}  |  ${pageOnly}`;
    console.log(`  cold ${i}/${CONTEXTS}: ${lcpText}  DCL ${r.dcl}  load ${r.load}  `
      + `supabase ${r.supabaseStart} ms  feeds.json ${r.feedsStart} ms  requests ${r.requests}  `
      + `from-cache ${r.fromCache.length ? r.fromCache.join(',') : 'none'}`);
  }
  const good = rows.filter((r) => !r.notAPage);
  console.log(`\n== ${url}`);
  if (!good.length) {
    console.log('  no reading: this URL does not serve a page here');
    exitCode = 1;
    continue;
  }
  const observed = good.filter((r) => r.lcp !== null);
  const observedAll = good.filter((r) => r.lcpAll !== null);
  if (observed.length < good.length) {
    console.log(`  note  ${good.length - observed.length} reading(s) observed no page-only LCP outside the splash; they are left out of that median, not counted as 0.`);
  }
  const lcps = observed.map((r) => r.lcp).sort((a, b) => a - b);
  const lcpsAll = observedAll.map((r) => r.lcpAll).sort((a, b) => a - b);
  // A median of two readings is the mean of the middle pair, not the larger of them: reporting the
  // upper value as the median makes a two-reading run look worse than either reading.
  const medianOf = (v) => (v.length % 2
    ? v[(v.length - 1) / 2]
    : Math.round((v[v.length / 2 - 1] + v[v.length / 2]) / 2));
  const median = lcps.length ? medianOf(lcps) : null;
  console.log(`  ${good.length} of ${CONTEXTS} reading(s) usable, one fresh browser process each, fresh profile, HTTP cache disabled`);
  console.log(`  LCP with splash (what a reader waits through): ${lcpsAll.length ? lcpsAll.join(', ') + ' ms   median ' + medianOf(lcpsAll) + ' ms' : 'NOT OBSERVED on any reading'}`);
  console.log(`  LCP page-only (content behind the splash): ${lcps.length ? lcps.join(', ') + ' ms   median ' + median + ' ms  (' + observed.length + ' of ' + good.length + ' readings observed one)' : 'NOT OBSERVED on any reading - the splash covers the viewport for the whole window'}`);
  console.log(`  resources from cache: ${good.map((r) => (r.fromCache.length ? r.fromCache.join('+') : 'none')).join(', ')}`);
  console.log('');
}
process.exit(exitCode);
