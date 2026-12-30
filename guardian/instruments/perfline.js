#!/usr/bin/env node
// perfline.js - one route, one pass, the numbers the weekly check asks for, from ONE load.
//
// WHY ONE SCRIPT: the weekly line wants FCP, LCP, TBT, long-task count, entry bytes on the wire and
// page bytes for the same load. Stitching that from three instruments measures three different loads
// and then reports them as one row, which is how a number stops describing anything.
//
// PROFILE: 390x844 DPR2, CPU 4x, 1.6 Mbps down / 750 kbps up, 150 ms RTT, fresh profile and cache
// disabled - the profile every other instrument here uses.
//
// WHAT IT CANNOT SAY: TBT here is the sum of (duration-50) over long tasks observed from navigation
// start to the settle window, not the TTI-bounded figure Lighthouse reports; the window is printed
// with the number so the two are never confused. Bytes are transfer sizes as the browser saw them.
//
// usage: node perfline.js <host> <route> <tag>
//   host: pages.dev | github.io   route: /documents/ | /interview/ | any path
const { open } = require('./cdp');
const fs = require('fs');

const HOSTS = {
  'pages.dev': 'https://nursegulf.pages.dev',
  'github.io': 'https://apdullah111.github.io/nursegulf',
};

const host = process.argv[2];
const route = process.argv[3];
const tag = process.argv[4] || '1';
const base = HOSTS[host];
if (!base || !route) {
  console.error('usage: node perfline.js <pages.dev|github.io> <route> <tag>');
  process.exit(2);
}

const OBS = `
window.__lt = [];
try {
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ start: e.startTime, dur: e.duration }); })
    .observe({ type: 'longtask', buffered: true });
} catch (e) {}
window.__lcp = null;
try {
  new PerformanceObserver((list) => {
    const es = list.getEntries();
    const e = es[es.length - 1];
    if (!e) return;
    const el = e.element;
    window.__lcp = { t: Math.round(e.startTime), size: e.size, tag: el ? el.tagName : null,
      cls: el && el.className ? String(el.className).slice(0, 40) : null };
  }).observe({ type: 'largest-contentful-paint', buffered: true });
} catch (e) {}
`;

(async () => {
  const url = base + route;
  const profile = '/tmp/ng/pfl-' + host.replace(/\W/g, '') + route.replace(/\W/g, '') + '-' + tag;
  // The port is derived from the tag, not Number(tag): a non-numeric tag gave port NaN and cdp.js
  // then waited thirty seconds for a browser that could never exist.
  const portSeed = [...String(tag)].reduce((a, c) => a + c.charCodeAt(0), 0);
  const page = await open({ profile, w: 390, h: 844, dpr: 2, port: 9700 + (portSeed % 200) });
  const rec = { host, route, url, tag };
  try {
    await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.send('Network.emulateNetworkConditions', {
      offline: false, latency: 150,
      downloadThroughput: Math.round(1.6 * 1024 * 1024 / 8),
      uploadThroughput: Math.round(750 * 1024 / 8),
      connectionType: 'cellular3g',
    });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: OBS });
    const t0 = Date.now();
    await page.send('Page.navigate', { url });
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const rs = await page.ev('document.readyState');
      if (rs === 'complete' && Date.now() - t0 > 6000) break;
      if (Date.now() - t0 > 25000) break;
    }
    await new Promise((r) => setTimeout(r, 2500));
    rec.fcp = await page.ev(`Math.round((performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||0)`);
    rec.lcp = await page.ev('JSON.stringify(window.__lcp)').then((s) => (s && s !== 'null' ? JSON.parse(s) : null));
    rec.longtasks = await page.ev('JSON.stringify(window.__lt)').then((s) => JSON.parse(s || '[]'));
    rec.tbt = Math.round(rec.longtasks.reduce((a, t) => a + Math.max(0, t.dur - 50), 0));
    rec.ltCount = rec.longtasks.length;
    rec.ltWindow = await page.ev('Math.round(performance.now())');
    rec.bytes = await page.ev(`JSON.stringify((() => {
      const nav = performance.getEntriesByType('navigation')[0] || {};
      const res = performance.getEntriesByType('resource');
      let wire = nav.transferSize || 0, decoded = nav.decodedBodySize || 0;
      let entry = null, entryWire = 0, entryDecoded = 0, jsWire = 0, jsDecoded = 0;
      for (const r of res) {
        wire += r.transferSize || 0;
        decoded += r.decodedBodySize || 0;
        if (/\\.js(\\?|$)/.test(r.name)) { jsWire += r.transferSize || 0; jsDecoded += r.decodedBodySize || 0; }
        if (/\\/assets\\/index-[\\w-]+\\.js$/.test(r.name) && !entry) {
          entry = r.name.split('/').pop();
          entryWire = r.transferSize || 0;
          entryDecoded = r.decodedBodySize || 0;
        }
      }
      return { entry, entryWire, entryDecoded, jsWire, jsDecoded, pageWire: wire, pageDecoded: decoded, resources: res.length };
    })())`).then((s) => JSON.parse(s));
    rec.status = null;
    try {
      for (const e of (page.session && page.session.events) || []) {
        if (e.method === 'Network.responseReceived' && e.params && e.params.type === 'Document' &&
            e.params.response && String(e.params.response.url).indexOf(url) === 0) rec.status = e.params.response.status;
      }
    } catch (e) { rec.status = null; }
    rec.elapsedMs = Date.now() - t0;
  } catch (e) {
    rec.error = String(e).slice(0, 200);
  } finally {
    try { await page.close(); } catch (e) {}
  }
  const out = '/tmp/ng/perfline-' + host.replace(/\W/g, '') + route.replace(/\W/g, '') + '-' + tag + '.json';
  fs.writeFileSync(out, JSON.stringify(rec, null, 1));
  console.log(JSON.stringify({ host, route, tag, fcp: rec.fcp, lcp: rec.lcp && rec.lcp.t, lcpCls: rec.lcp && rec.lcp.cls,
    tbt: rec.tbt, lt: rec.ltCount, entry: rec.bytes && rec.bytes.entry, entryWire: rec.bytes && rec.bytes.entryWire,
    pageWire: rec.bytes && rec.bytes.pageWire, pageDecoded: rec.bytes && rec.bytes.pageDecoded,
    status: rec.status, err: rec.error || null }));
})();
