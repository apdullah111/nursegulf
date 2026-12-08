/* The wire, not the filesystem: what actually crosses a throttled link, per request, with
   compression on or off. Same 360 / DPR 2 / touch / 400 ms / 400 kbps / 4x CPU profile as the
   heavy pass, so the numbers are comparable to it. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import puppeteer from 'puppeteer-core';

const DIR = process.argv[2] || 'dist';
const GZIP = process.argv[3] === 'gzip';
const PORT = +(process.argv[4] || 4977);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };
const rows = new Map();
const compressible = /\.(html|js|css|json|svg)$/;

const srv = http.createServer((q, r) => {
  let u = q.url.split('?')[0].replace(/^\/nursegulf/, '') || '/';
  const send = (f) => {
    let buf;
    try { buf = fs.readFileSync(f); } catch { return false }
    const ext = path.extname(f);
    let body = buf, enc = null;
    if (GZIP && compressible.test(f) && /gzip/.test(q.headers['accept-encoding'] || '')) {
      body = zlib.gzipSync(buf, { level: 9 }); enc = 'gzip';
    }
    const cur = rows.get(u) || { raw: 0, wire: 0, enc: enc || 'identity', type: types[ext] || 'other' };
    cur.raw += buf.length; cur.wire += body.length; cur.enc = enc || 'identity';
    rows.set(u, cur);
    r.setHeader('content-type', types[ext] || 'application/octet-stream');
    if (enc) r.setHeader('content-encoding', enc);
    r.end(body); return true;
  };
  if (send(path.join(DIR, u === '/' ? 'index.html' : u))) return;
  if (u.endsWith('/') && send(path.join(DIR, u, 'index.html'))) return;
  if (send(path.join(DIR, 'index.html'))) return;
  r.statusCode = 404; r.end('');
}).listen(PORT);

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const cdp = await pg.createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const t0 = Date.now();
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`, { waitUntil: 'load', timeout: 180000 });
const tLoad = Date.now() - t0;
const nav = await pg.evaluate(() => {
  const n = performance.getEntriesByType('navigation')[0] || {};
  const paints = performance.getEntriesByType('paint').map((p) => ({ n: p.name, t: Math.round(p.startTime) }));
  return { domContentLoaded: Math.round(n.domContentLoadedEventEnd || 0), load: Math.round(n.loadEventEnd || 0), paints };
});
const tBegin = await pg.evaluate(async () => {
  for (let i = 0; i < 1200; i++) { if (document.querySelector('.sim-begin')) return Math.round(performance.now()); await new Promise((r) => setTimeout(r, 25)); }
  return -1;
});
/* did the throttle reach the subresources, or only the document? requestStart -> responseStart
   is one round trip; under this profile nothing can come back faster than 400 ms. */
const rtt = await pg.evaluate(() => performance.getEntriesByType('resource').map((r) => ({
  u: r.name.replace(location.origin + '/nursegulf', ''), ttfb: Math.round(r.responseStart - r.requestStart), dur: Math.round(r.duration),
})).sort((a, b2) => b2.dur - a.dur).slice(0, 6));
const list = [...rows.entries()].map(([u, v]) => ({ u, rawKB: +(v.raw / 1024).toFixed(1), wireKB: +(v.wire / 1024).toFixed(1), enc: v.enc })).sort((a, b2) => b2.wireKB - a.wireKB);
const rawTotal = +list.reduce((a, r) => a + r.rawKB, 0).toFixed(1);
const wireTotal = +list.reduce((a, r) => a + r.wireKB, 0).toFixed(1);
console.log(JSON.stringify({ dir: DIR, compression: GZIP ? 'gzip' : 'identity', gotoToLoadMs: tLoad, ...nav, simBeginReadyMs: tBegin, rawTotalKB: rawTotal, wireTotalKB: wireTotal }, null, 0));
console.log('RTT ' + JSON.stringify(rtt));
for (const r of list) console.log(String(r.wireKB).padStart(8) + ' wire ' + String(r.rawKB).padStart(8) + ' raw  ' + r.enc.padEnd(8) + ' ' + r.u);
await b.close(); srv.close();
