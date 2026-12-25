/* What the sim route actually pulls down, file by file. Bytes are the files served, so the
   tally does not depend on the throttle; the throttle runs are for timing, this is for weight. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const PORT = 4321;
const tally = new Map();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };

const srv = http.createServer((q, r) => {
  let u = q.url.split('?')[0].replace(/^\/nursegulf/, '') || '/';
  const send = (f) => {
    try {
      const buf = fs.readFileSync(f);
      tally.set(u, (tally.get(u) || 0) + buf.length);
      r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream');
      r.end(buf); return true;
    } catch { return false }
  };
  if (send(path.join('dist', u === '/' ? 'index.html' : u))) return;
  if (u.endsWith('/') && send(path.join('dist', u, 'index.html'))) return;
  if (send(path.join('dist', 'index.html'))) return;
  r.statusCode = 404; r.end('');
}).listen(PORT);

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await pg.goto(`http://127.0.0.1:${PORT}/nursegulf/sim`, { waitUntil: 'load' });
await pg.waitForSelector('.sim-begin', { timeout: 60000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1500));

const rows = [...tally.entries()].map(([u, n]) => ({ u, kb: +(n / 1024).toFixed(1) })).sort((a, b2) => b2.kb - a.kb);
const total = rows.reduce((a, r) => a + r.kb, 0);
const group = (re) => +rows.filter((r) => re.test(r.u)).reduce((a, r) => a + r.kb, 0).toFixed(1);
console.log('TOTAL_KB', total.toFixed(1));
console.log('js', group(/\.js$/), 'css', group(/\.css$/), 'font', group(/\.woff2$/), 'img', group(/\.(webp|png|svg|ico)$/), 'html', group(/\.html$/));
for (const r of rows) console.log(String(r.kb).padStart(8), r.u);
await b.close(); srv.close();
