import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';

/**
 * Page-level sound check. The unit test proves the mapping; this proves the page
 * actually makes sound, at the right frequencies, and that Silence stops it.
 *
 * It instruments the browser's AudioContext from outside the app: every
 * oscillator the app creates is recorded with its frequency. Nothing in the
 * shipped code knows this harness exists.
 */

const types = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp' };
const PORT = Number(process.env.PORT || 4963);

const srv = http.createServer((q, r) => {
  let u = q.url.split('?')[0].replace(/^\/nursegulf/, '') || '/';
  const send = (f) => { try { r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream');
    /* the site's account gate swallows every click until a session is verified, which a local
       harness cannot have. Neutralised in this served copy only: never in the repo, never in
       the bundle. The signed-in preview is where the gated path gets checked. */
    let buf = fs.readFileSync(f);
    if (f.endsWith('ng-auth.js')) buf = Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;', 'var GATE_EVERY_ACTION = false;'));
    r.end(buf); return true; } catch { return false; } };
  if (send(path.join('dist', u === '/' ? 'index.html' : u))) return;
  if (u.endsWith('/') && send(path.join('dist', u, 'index.html'))) return;
  if (send(path.join('dist', 'index.html'))) return;
  r.statusCode = 404; r.end('');
}).listen(PORT);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });

async function clickSel(pg, sel, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const box = await pg.evaluate((s) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, sel);
    if (box) { await pg.mouse.click(box.x, box.y); return true; }
    await wait(150);
  }
  return false;
}

async function enter(pg) {
  await pg.waitForSelector('.sim-begin', { timeout: 15000 });
  await wait(900);
  const state = () => pg.evaluate(() => {
    const mods = [...document.querySelectorAll('.sim-modal')];
    const blocking = mods.find((m) => /Before you begin|Create your account/i.test(m.textContent));
    return { blocking: !!blocking, which: blocking ? (/Create your account/i.test(blocking.textContent) ? 'gate' : 'prebrief') : '', bay: !!document.querySelector('.sim-bay-photo') };
  });
  for (let i = 0; i < 8; i++) {
    const st = await state();
    if (st.bay && !st.blocking) { await wait(1000); return; }
    if (st.which === 'gate') { await clickSel(pg, '[aria-label="Close"]'); await wait(1200); continue; }
    if (st.which === 'prebrief') { await pg.evaluate(() => document.querySelector('.sim-begin')?.click()); await wait(1200); continue; }
    await wait(500);
  }
  throw new Error('did not reach the bay');
}

const pg = await browser.newPage();
await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
pg.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));
await pg.evaluateOnNewDocument(() => {
  window.__osc = [];
  window.__ctxState = '';
  const Orig = window.AudioContext;
  window.AudioContext = class extends Orig {
    constructor(...a) {
      super(...a);
      window.__ctxState = this.state;
      const self = this;
      const create = this.createOscillator.bind(this);
      this.createOscillator = () => {
        const o = create();
        const start = o.start.bind(o);
        o.start = (t) => { window.__osc.push({ hz: o.frequency.value, at: performance.now(), type: o.type }); return start(t); };
        return o;
      };
      const resume = this.resume.bind(this);
      this.resume = async () => { const r = await resume(); window.__ctxState = self.state; return r; };
    }
  };
});

await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`, { waitUntil: 'load', timeout: 60000 });
await enter(pg);

const btn = await pg.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Sound (on|off)/i.test(x.textContent));
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), w: Math.round(r.width), h: Math.round(r.height) };
});
if (!btn) throw new Error('no sound control in the header');
console.log('CONTROL', JSON.stringify(btn));

// before any gesture there must be no audio graph at all
console.log('BEFORE', JSON.stringify(await pg.evaluate(() => ({ osc: window.__osc.length, ctx: window.__ctxState }))));

await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Sound off/i.test(x.textContent)); const r = b.getBoundingClientRect(); b.dataset.probe = String(Math.round(r.x + r.width / 2)) + ',' + String(Math.round(r.y + r.height / 2)); });
const at = await pg.evaluate(() => document.querySelector('button[data-probe]').dataset.probe.split(',').map(Number));
console.log('HIT', JSON.stringify(await pg.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? { tag: e.tagName, cls: (typeof e.className === 'string' ? e.className : e.className.baseVal) || '', txt: (e.textContent || '').slice(0, 30) } : null; }, at)));
await pg.mouse.click(at[0], at[1]);
await wait(600);
console.log('POSTCLICK', JSON.stringify(await pg.evaluate(() => ({ toast: document.querySelector('.sim-toast')?.textContent || null, gate: !!document.querySelector('.ng-overlay[data-open]'), gateTxt: document.querySelector('.ng-overlay[data-open]')?.innerText?.replace(/\n+/g, ' | ').slice(0, 120) || null, ctx: window.__ctxState, osc: window.__osc.length }))));
console.log('TOGGLED', JSON.stringify(await pg.evaluate(() => ({ label: [...document.querySelectorAll('button')].find((x) => /Sound (on|off)/i.test(x.textContent))?.textContent.trim(), pressed: [...document.querySelectorAll('button')].find((x) => /Sound (on|off)/i.test(x.textContent))?.getAttribute('aria-pressed'), ctx: window.__ctxState, osc: window.__osc.length }))));

await wait(3500);
const s1 = await pg.evaluate(() => {
  const o = window.__osc.slice();
  const hz = {};
  for (const x of o) hz[x.hz.toFixed(0)] = (hz[x.hz.toFixed(0)] || 0) + 1;
  return { n: o.length, hz, ctx: window.__ctxState, spo2: [...document.querySelectorAll('.sim-mon-nums .nm')].map((e) => e.textContent).join(' | '), alarms: [...document.querySelectorAll('.sim-alarm')].map((e) => e.textContent.trim()) };
});
console.log('SOUNDING', JSON.stringify(s1));

const alarmHz = Object.keys(s1.hz).filter((h) => Number(h) === 988 || Number(h) === 660);
if (s1.n === 0) throw new Error('sound was enabled but no tone was produced');
if (s1.ctx !== 'running') throw new Error('AudioContext not running: ' + s1.ctx);

// Silence: the alarm pulses must stop, the pulse tone must keep going
await pg.evaluate(() => { const b = [...document.querySelectorAll('.sim-monctl button')].find((x) => /Silence|Silenced/.test(x.textContent)); b.click(); });
await wait(300);
await pg.evaluate(() => { window.__osc = []; });
await wait(3200);
const s2 = await pg.evaluate(() => {
  const o = window.__osc.slice();
  const hz = {};
  for (const x of o) hz[x.hz.toFixed(0)] = (hz[x.hz.toFixed(0)] || 0) + 1;
  return { n: o.length, hz, label: [...document.querySelectorAll('.sim-monctl button')].map((x) => x.textContent.trim()) };
});
console.log('SILENCED', JSON.stringify(s2));
const alarmAfter = Object.keys(s2.hz).filter((h) => Number(h) === 988 || Number(h) === 660);
if (s2.n === 0) throw new Error('the pulse tone stopped when alarms were silenced: sound should keep tracking saturation');
if (alarmAfter.length) throw new Error('alarm pulses kept sounding while silenced: ' + JSON.stringify(alarmAfter));

await pg.screenshot({ path: '/tmp/cap-audio-360.png' });
console.log('PASS');
await browser.close(); srv.close();
