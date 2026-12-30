// lcpwaterfall.js - why does NAV.pw-snav win the LCP race on /interview/?
// Same profile as lcp2.js: 390x844 DPR2, cold cache, CPU 4x, 1.6 Mbps down / 750 kbps up, 150 ms RTT.
// Read-only: it measures the served page, it does not change anything.
// usage: node lcpwaterfall.js [host] [route]
const { open } = require('/tmp/ng/inst/cdp.js');

const HOSTS = {
  'pages.dev': 'https://nursegulf.pages.dev',
  'github.io': 'https://apdullah111.github.io/nursegulf',
};

const OBSERVER = `
window.__lcp = null;
try {
  new PerformanceObserver((list) => {
    const es = list.getEntries();
    const e = es[es.length - 1];
    if (!e) return;
    const el = e.element;
    window.__lcp = { t: Math.round(e.startTime), size: e.size,
      tag: el ? el.tagName : null, cls: el && el.className ? String(el.className).slice(0, 40) : null,
      text: el && el.textContent ? String(el.textContent).replace(/\\s+/g, ' ').trim().slice(0, 60) : null };
  }).observe({ type: 'largest-contentful-paint', buffered: true });
} catch (e) {}
`;

(async () => {
  const which = process.argv[2] || 'pages.dev';
  const route = process.argv[3] || '/interview/';
  const mode = process.argv[4] || '';
  const base = HOSTS[which];
  if (!base) { console.error('unknown host ' + which); process.exit(2); }
  const url = base + route;

  const page = await open({ profile: '/tmp/ng/prof-wf-' + Date.now(), w: 390, h: 844, dpr: 2, port: 9700 });
  const rec = { host: which, route, url, mode };
  try {
    await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.send('Network.emulateNetworkConditions', {
      offline: false, latency: 150,
      downloadThroughput: Math.round(1.6 * 1024 * 1024 / 8),
      uploadThroughput: Math.round(750 * 1024 / 8),
      connectionType: 'cellular3g',
    });
    await page.send('Network.enable', {});
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (mode === 'nofont') await page.send('Network.setBlockedURLs', { urls: ['*.woff2'] });
    if (mode === 'nocss') await page.send('Network.setBlockedURLs', { urls: ['*/assets/index-*.css'] });
    if (mode === 'noauth') await page.send('Network.setBlockedURLs', { urls: ['*/auth/ng-auth.css'] });
    if (mode === 'noentry') await page.send('Network.setBlockedURLs', { urls: ['*/assets/index-*.js'] });
    if (mode === 'nobg') await page.send('Network.setBlockedURLs', { urls: ['*/assets/BgLayer-*.js'] });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });
    const t0 = Date.now();
    await page.send('Page.navigate', { url });
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const rs = await page.ev('document.readyState');
      if (rs === 'complete' && Date.now() - t0 > 6000) break;
      if (Date.now() - t0 > 25000) break;
    }
    await new Promise((r) => setTimeout(r, 2500));

    rec.lcp = await page.ev('JSON.stringify(window.__lcp)').then((s) => (s && s !== 'null' ? JSON.parse(s) : null));
    rec.nav = await page.ev(`JSON.stringify((() => { const n = performance.getEntriesByType('navigation')[0] || {};
      return { dcl: Math.round(n.domContentLoadedEventEnd||0), load: Math.round(n.loadEventEnd||0),
               fcp: Math.round((performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||0),
               transferSize: n.transferSize||0, encodedBodySize: n.encodedBodySize||0 }; })())`).then((s) => JSON.parse(s));

    // The document's own requests, relative to navigation start, from resource timing.
    rec.resources = await page.ev(`JSON.stringify(performance.getEntriesByType('resource').map((r) => ({
      name: r.name.replace(location.origin, ''),
      type: r.initiatorType,
      start: Math.round(r.startTime),
      end: Math.round(r.responseEnd),
      bytes: r.transferSize || 0,
      encoded: r.encodedBodySize || 0,
      proto: r.nextHopProtocol || null
    })))`).then((s) => JSON.parse(s));

    // Which of them the parser needs before first paint: head stylesheets, and the entry module.
    rec.head = await page.ev(`JSON.stringify((() => {
      const css = [].map.call(document.querySelectorAll('link[rel=stylesheet]'), (l) => l.getAttribute('href'));
      const preload = [].map.call(document.querySelectorAll('link[rel=preload]'), (l) => (l.getAttribute('as')||'') + ' ' + l.getAttribute('href'));
      const fonts = [];
      for (const sh of document.styleSheets) {
        let rules; try { rules = sh.cssRules; } catch (e) { continue; }
        for (const r of rules || []) {
          if (r.constructor && r.constructor.name === 'CSSFontFaceRule') {
            const s = r.style;
            fonts.push({ family: s.fontFamily, display: s.fontDisplay || '(none)', src: (s.src||'').slice(0, 60) });
          }
        }
      }
      return { css, preload, fonts, fontPreloads: [].filter.call(document.querySelectorAll('link[rel=preload]'), (l) => l.getAttribute('as') === 'font').length };
    })()`).then((s) => JSON.parse(s));

    // Was the nav painted before the hero content? Compare paint timing of the LCP element's box
    // with the first text in main, from the paint entries we can see.
    rec.paints = await page.ev(`JSON.stringify(performance.getEntriesByType('paint').map((p) => ({ name: p.name, t: Math.round(p.startTime) })))`).then((s) => JSON.parse(s));
  } catch (e) {
    rec.error = String(e).slice(0, 300);
  } finally {
    try { await page.close(); } catch (e) {}
  }

  // Summarise: everything that finished before the LCP paint, newest first.
  if (rec.lcp && rec.resources) {
    const t = rec.lcp.t;
    const before = rec.resources.filter((r) => r.end <= t).sort((a, b) => b.end - a.end);
    rec.lastBeforeLcp = before.slice(0, 8);
    rec.bytesBeforeLcp = before.reduce((n, r) => n + r.bytes, 0);
    rec.firstAfterLcp = rec.resources.filter((r) => r.start >= t).slice(0, 3);
  }
  console.log(JSON.stringify(rec, null, 1));
})();
