/**
 * Served performance check: what a reader's browser actually pays, on a phone profile.
 *
 * Profile, fixed here so every checkpoint compares like with like: 390x844 at DPR 2, mobile UA,
 * 4x CPU throttle, 1.6 Mbps down / 750 kbps up, 150 ms RTT, cache disabled. Two LCP readings are
 * reported because they answer different questions: the page's own largest paint with the arrival
 * splash excluded (the number the site is held to), and the splash-inclusive reading (what the
 * arrival costs). A splash regression shows up in the second and cannot hide in the first.
 *
 * WHAT A NUMBER FROM THIS INSTRUMENT CANNOT TELL YOU. Two rules, both learned the hard way on
 * 21 December 2026, when a 2.9 s regression on /plan/ was blamed first on a code split and then on a
 * fetch, and was neither.
 *
 * 1. A CANDIDATE IS NOT A PAINT OF THE PAGE YOU THINK. This instrument keeps the LARGEST candidate
 *    start time, and Chrome only emits a new largest-contentful-paint entry for a paint that is
 *    STRICTLY larger than the previous one. So a number that jumps between runs can mean the page
 *    itself is unstable - two different elements competing to be largest, or a late re-render that
 *    happens to outgrow the prerendered body - rather than that the connection is. Before quoting a
 *    jump, ask which element won and whether a second paint could have replaced it. Same class as
 *    the zero column below: a number that changes for a reason the instrument does not report.
 *
 * 2. A NETWORK LOG CANNOT TELL A FIRST PAINT FROM A REPAINT. The log answers "what was fetched and
 *    when"; it does not answer "why was the paint late". On /plan/ the network log showed a chunk
 *    arriving 2.9 s late and the obvious reading was a fetch that started late. Instrumenting the
 *    load instead - a buffered PerformanceObserver for every LCP candidate, plus a MutationObserver
 *    on #root - showed the page painting at 4.6 s in both builds and the extra time coming from
 *    whether hydration wiped the prerendered body before or after that paint. To answer a question
 *    about paint, watch the paint.
 *
 * AND ONE FACT ABOUT THIS SITE: the arrival splash is his design - the name, the dust, the three to
 * four second hold, the scatter - and it is the largest paint until it is removed. So on a page that
 * carries it, LCP here is the HANDOFF time by construction, not a first-paint time, and tuning
 * anything before the handoff will not move it. Report the handoff and what paints behind it; do not
 * buy a number by weakening the intro.
 *
 * TWO LOADS, ONE INSTRUMENT EACH (26 December 2026). The timed pass used to carry CSS rule-usage
 * tracking on the same page it timed, and on /credits/ that cost 2,435 ms of splash time by itself:
 * 7,556 ms with coverage against 5,121 ms without, same binary, same profile, minutes apart. A harness
 * that slows the page while timing it reports a browser no reader has used. Timings now come from a
 * plain load; the rule-usage figures come from a SECOND load of the same URL whose timings are thrown
 * away. The coverage pass is kept, not dropped: a measurement removed to make a number look better is
 * worse than an inflated one.
 *
 * Usage: node perf-check.mjs <url> [<url> ...]
 *
 * For each URL it reports: LCP, long tasks (count, total, worst), DCL and load, the splash's lifetime
 * (when the overlay leaves the DOM, and when the page first becomes readable), the resource count and
 * transfer bytes, the CSS files fetched with their wire sizes, and how much of the CSS is actually
 * used (CDP coverage). Everything is measured against the served URL, never a branch.
 */
import puppeteer from 'puppeteer-core';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const urls = process.argv.slice(2);
if (!urls.length) { console.error('usage: node perf-check.mjs <url> [...]'); process.exit(2); }

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});

const results = [];

async function timedPass(url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  const cdp = await page.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  // a slow phone: 4x CPU, slow 4G
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.evaluateOnNewDocument(() => {
    window.__perf = { lcp: 0, lcpEl: '', lcpPage: 0, lcpPageEl: '', lcpEntries: 0, fcp: null, longTasks: [], splashSeen: null, splashGone: null, readable: null };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__perf.lcpEntries++;
        const el = e.element;
        const label = (el && (el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''))) || e.url || '';
        if (e.startTime > window.__perf.lcp) { window.__perf.lcp = e.startTime; window.__perf.lcpEl = label; }
        const inSplash = el && typeof el.closest === 'function' && el.closest('#ng-intro');
        if (!inSplash && e.startTime > window.__perf.lcpPage) { window.__perf.lcpPage = e.startTime; window.__perf.lcpPageEl = label; }
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__perf.longTasks.push(Math.round(e.duration));
    }).observe({ type: 'longtask', buffered: true });
    /* Whether a contentful paint happened at all, so a run with no LCP entry can say WHY it has none
       (nothing painted vs painted but no candidate emitted) instead of just printing zero. */
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__perf.fcp = Math.round(e.startTime);
    }).observe({ type: 'paint', buffered: true });
    const t0 = performance.now();
    /* The overlay is not in the prerendered HTML - ng-intro.js inserts it - so "absent" means nothing
       until it has first been present. Record both, and only call it gone after it has been seen. */
    const watch = () => {
      const el = document.getElementById('ng-intro');
      if (el && window.__perf.splashSeen === null) window.__perf.splashSeen = Math.round(performance.now());
      if (window.__perf.splashSeen !== null && window.__perf.splashGone === null && !el) window.__perf.splashGone = Math.round(performance.now());
      if (window.__perf.readable === null && document.querySelector('[data-ng-app], main.wrap')) window.__perf.readable = Math.round(performance.now());
      setTimeout(watch, 20);
    };
    watch();
  });

  const started = Date.now();
  const skipAt = Number(process.env.SKIP_AT || 0);
  const nav = page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch((e) => console.error('goto', url, e.message));
  const skipHow = process.env.SKIP_HOW || 'click';
  if (skipAt) {
    /* The splash says any click, tap, key or scroll skips it. Do exactly that, once, and see how
       quickly the page becomes the page. */
    setTimeout(() => {
      const go = skipHow === 'key' ? page.keyboard.press('Space')
        : skipHow === 'tap' ? page.touchscreen.tap(195, 500)
        : page.mouse.click(195, 500);
      go.catch(() => {});
    }, skipAt);
  }
  await nav;
  /* THE SETTLE IS A WINDOW, NOT A CLOCK (26 December 2026). A fixed 3,000 ms after load read the LCP
     buffer at about 6,150 ms on /credits/ and found no entry, so the instrument printed NOT-RUN - while
     that page's one entry has a startTime of 2,704 ms. A start time and a DELIVERY time are different
     things: entries are queued and handed to the observer when the browser next gets a frame, and under
     4x CPU throttle that lagged the read. So the wait now ends when an entry has actually been
     delivered (floor 3,000 ms) or at a hard cap (12,000 ms), and the lag at which the first entry was
     seen is reported beside the number. A NOT-RUN now means "none within the cap", not "none yet". */
  const SETTLE_FLOOR = Number(process.env.SETTLE_FLOOR_MS || 3000);
  const SETTLE_CAP = Number(process.env.SETTLE_CAP_MS || 12000);
  let lcpSeenAt = null;
  for (;;) {
    await new Promise((r) => setTimeout(r, 250));
    const waited = Date.now() - started;
    const n = await page.evaluate(() => (window.__perf ? window.__perf.lcpEntries : 0)).catch(() => 0);
    if (n > 0 && lcpSeenAt === null) lcpSeenAt = waited;
    if (lcpSeenAt !== null && waited >= SETTLE_FLOOR) break;
    if (waited >= SETTLE_CAP) break;
  }

  const facts = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const res = performance.getEntriesByType('resource').map((r) => ({
      name: r.name.split('/').slice(-1)[0], type: r.initiatorType,
      bytes: r.transferSize || r.encodedBodySize || 0, dur: Math.round(r.duration),
    }));
    const css = res.filter((r) => r.name.endsWith('.css'));
    const js = res.filter((r) => r.name.endsWith('.js'));
    const img = res.filter((r) => /\.(webp|png|jpe?g|svg|avif)$/.test(r.name));
    const font = res.filter((r) => /\.(woff2?|ttf|otf)$/.test(r.name));
    const sum = (a) => a.reduce((n, r) => n + r.bytes, 0);
    return {
      lcp: Math.round(window.__perf.lcp), lcpEl: window.__perf.lcpEl, lcpEntries: window.__perf.lcpEntries, fcp: window.__perf.fcp,
      lcpPage: Math.round(window.__perf.lcpPage), lcpPageEl: window.__perf.lcpPageEl,
      longTasks: window.__perf.longTasks, splashSeen: window.__perf.splashSeen, splashGone: window.__perf.splashGone, readable: window.__perf.readable,
      dcl: Math.round(nav.domContentLoadedEventEnd || 0), load: Math.round(nav.loadEventEnd || 0),
      requests: res.length, bytes: sum(res),
      js: { n: js.length, bytes: sum(js) }, cssFiles: css.map((c) => ({ name: c.name, bytes: c.bytes })), cssBytes: sum(css),
      img: { n: img.length, bytes: sum(img) }, font: { n: font.length, bytes: sum(font) },
      heading: (document.querySelector('h1') || {}).textContent || '',
    };
  });

  await page.close();
  return { ...facts, lcpSeenAt, settleCapMs: SETTLE_CAP };
}

/* The coverage pass: the same URL, a second load, rule-usage tracking on, and no timing reported from
   it. It answers one question - how much of the parsed CSS the page actually used - and its cost must
   never reach the numbers above. */
async function coveragePass(url) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  const cdp = await page.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  await cdp.send('CSS.startRuleUsageTracking');
  await page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch((e) => console.error('coverage goto', url, e.message));
  await new Promise((r) => setTimeout(r, 3000));
  const coverage = await cdp.send('CSS.stopRuleUsageTracking').catch(() => null);
  let cssUsed = null, cssTotal = null;
  if (coverage && coverage.ruleUsage) {
    let used = 0, total = 0;
    const byStyle = new Map();
    for (const r of coverage.ruleUsage) {
      const k = r.styleSheetId;
      const v = byStyle.get(k) || { used: 0, total: 0 };
      v.total += r.endOffset - r.startOffset;
      if (r.used) v.used += r.endOffset - r.startOffset;
      byStyle.set(k, v);
    }
    for (const v of byStyle.values()) { used += v.used; total += v.total; }
    cssUsed = used; cssTotal = total;
  }
  await page.close();
  return { cssUsedBytes: cssUsed, cssTotalBytes: cssTotal };
}

for (const url of urls) {
  const started = Date.now();
  const facts = await timedPass(url);
  const cov = await coveragePass(url);
  results.push({ url, elapsed: Date.now() - started, ...facts, ...cov });
}
await browser.close();

for (const r of results) {
  const lt = r.longTasks || [];
  const splash = r.splashSeen === null ? 'never shown' : (r.splashGone === null ? `inserted at ${r.splashSeen} ms, never removed` : `inserted at ${r.splashSeen} ms, removed at ${r.splashGone} ms (${r.splashGone - r.splashSeen} ms on screen)`);
  console.log(`\n== ${r.url}`);
  /* A ZERO IN A COLUMN CALLED LCP IS NOT A READING. Since 21 December 2026 the arrival splash paints its
     line at first paint, so it is the largest paint from the first frame and no page-level candidate
     ever beats it - which means the page-only column emits nothing at all and used to print "0 ms".
     That reads like a perfect score and is the opposite: it is a measurement that was never taken.
     When there is no page-level entry, say what did happen and why there is no column value. */
  /* NOT-RUN IS A READING OF ITS OWN (26 December 2026). The two branches below used to be the whole
     story, so a run in which the observer recorded NO entry at all printed "splash-inclusive 0 ms",
     which reads as a perfect score. It is not a score: it is a measurement that was never taken - on
     /credits/ a capture reported no entry at all while a probe on the same page in the same period
     recorded one at 6,208 ms. The entry COUNT is now carried with the number, and a zero count refuses
     to print a number, because a column that cannot tell "zero" from "never seen" cannot be quoted. */
  if (!r.lcpEntries) {
    const why = r.fcp === null
      ? 'the browser produced no first-contentful-paint either, so nothing contentful was painted in this run'
      : `first-contentful-paint did happen (${r.fcp} ms) but no largest-contentful-paint candidate was ever emitted`;
    console.log(`  LCP NOT-RUN - no largest-contentful-paint entry was recorded within the ${r.settleCapMs || 12000} ms observation window: ${why}. Neither the page-only nor the splash-inclusive reading exists for this run.`);
  } else {
    /* AN ENTRY WITH NO ELEMENT IS A PARTIAL READING (26 December 2026). On /credits/ the entry existed
       at 4,356 ms and carried no element at all, which printed as "(none)" beside a normal-looking
       number. Say what it is: the time is real, the element behind it is not identified. */
    const who = (s) => s || 'entry present, element not identified';
    const pageOnly = r.lcpPage > 0
      ? `LCP page-only ${r.lcpPage} ms (${who(r.lcpPageEl)})`
      : `LCP page-only not applicable - the splash element ${who(r.lcpEl)} was the largest paint from first paint at ${r.lcp} ms, so no page-level candidate ever beat it`;
    console.log(`  ${pageOnly}   splash-inclusive ${r.lcp} ms (${who(r.lcpEl)})${r.lcpSeenAt !== null ? `   [first entry delivered at ${r.lcpSeenAt} ms]` : ''}`);
  }
  console.log(`  DCL ${r.dcl} ms   load ${r.load} ms`);
  console.log(`  splash: ${splash}; page content present at ${r.readable === null ? 'not seen' : r.readable + ' ms'}`);
  console.log(`  long tasks: ${lt.length}${lt.length ? `, total ${lt.reduce((a, b) => a + b, 0)} ms, worst ${Math.max(...lt)} ms` : ''}`);
  console.log(`  requests ${r.requests}, transfer ${(r.bytes / 1024).toFixed(0)} KB  [js ${(r.js.bytes / 1024).toFixed(0)} KB in ${r.js.n}, css ${(r.cssBytes / 1024).toFixed(1)} KB in ${r.cssFiles.length}, images ${(r.img.bytes / 1024).toFixed(0)} KB in ${r.img.n}, fonts ${(r.font.bytes / 1024).toFixed(0)} KB in ${r.font.n}]`);
  if (r.cssFiles.length) console.log(`  css files: ${r.cssFiles.map((c) => `${c.name} ${(c.bytes / 1024).toFixed(1)} KB`).join(', ')}`);
  if (r.cssTotalBytes) console.log(`  css used ${(r.cssUsedBytes / 1024).toFixed(1)} KB of ${(r.cssTotalBytes / 1024).toFixed(1)} KB parsed (${Math.round((r.cssUsedBytes / r.cssTotalBytes) * 100)}%) [coverage pass: second load, its timings discarded]`);
}
