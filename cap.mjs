import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';

/**
 * Capture harness. It asserts that it reached the bay before it shoots anything,
 * because an unreliable harness is how a wrong claim gets made.
 *
 * The gate behaviour it drives is the one approved: Begin dismisses the prebrief and
 * opens the account dialog, and closing that dialog leaves you in the bay. The earlier
 * flakiness was clicking Begin before hydration, then closing the dialog and finding
 * the prebrief still there. So every step here is a real mouse click at the element's
 * box, with a wait for the element to exist first.
 */

const types = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp' };
const PORT = Number(process.env.PORT || 4961);

const srv = http.createServer((q, r) => {
  let u = q.url.split('?')[0].replace(/^\/nursegulf/, '') || '/';
  const send = (f) => { try { r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); return true; } catch { return false; } };
  if (send(path.join('dist', u === '/' ? 'index.html' : u))) return;
  if (u.endsWith('/') && send(path.join('dist', u, 'index.html'))) return;
  if (send(path.join('dist', 'index.html'))) return;
  r.statusCode = 404; r.end('');
}).listen(PORT);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });

/** click the centre of a selector's box with a real mouse event */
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

/** get past the prebrief and the account gate, or throw */
async function enter(pg) {
  await pg.waitForSelector('.sim-begin', { timeout: 15000 });
  await wait(900);
  const state = () => pg.evaluate(() => {
    const mods = [...document.querySelectorAll('.sim-modal')];
    const blocking = mods.find((m) => /Before you begin|Create your account/i.test(m.textContent));
    return {
      blocking: !!blocking,
      which: blocking ? (/Create your account/i.test(blocking.textContent) ? 'gate' : 'prebrief') : '',
      bay: !!document.querySelector('.sim-bay-photo'),
      close: !!document.querySelector('[aria-label="Close"]'),
    };
  });
  for (let i = 0; i < 8; i++) {
    const st = await state();
    if (st.bay && !st.blocking) { await wait(1000); return; }
    if (st.which === 'gate') { await clickSel(pg, '[aria-label="Close"]'); await wait(1200); continue; }
    if (st.which === 'prebrief') { await pg.evaluate(() => document.querySelector('.sim-begin')?.click()); await wait(1200); continue; }
    await wait(500);
  }
  throw new Error('did not reach the bay: ' + JSON.stringify(await state()));
}

const fps = (pg) => pg.evaluate(() => new Promise((res) => {
  const d = []; let last = performance.now(); let n = 0;
  const f = (t) => { d.push(t - last); last = t; n++; if (n < 240) requestAnimationFrame(f); else { const s = d.slice(5).sort((a, b) => a - b); res({ median_ms: +s[Math.floor(s.length / 2)].toFixed(2), fps: +(1000 / s[Math.floor(s.length / 2)]).toFixed(1), p95_ms: +s[Math.floor(s.length * 0.95)].toFixed(2) }); } };
  requestAnimationFrame(f);
}));

const shots = process.argv.slice(2);
const want = shots.length ? shots : ['360', '1280'];

for (const tag of want) {
  const phone = tag.startsWith('360');
  const pg = await browser.newPage();
  await pg.setViewport({ width: phone ? 360 : 1280, height: phone ? 800 : 900, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  pg.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`, { waitUntil: 'load', timeout: 60000 });
  await enter(pg);
  await wait(1200);
  if (tag.endsWith('-bag')) {
    const wait2 = (ms) => new Promise((r) => setTimeout(r, ms));
    // the site's account dialog is .ng-overlay[data-open], not .sim-modal: it covers
    // the whole page at the top z-index, so nothing behind it can be clicked.
    const gate = await pg.evaluate(() => !!document.querySelector('.ng-overlay[data-open]'));
    if (gate) throw new Error('account dialog still open: clicks cannot reach the bay');
    const tab = await pg.evaluate(() => { const b=[...document.querySelectorAll('.sim-cats button')].find(x=>/Fluid/i.test(x.textContent)); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; });
    if (!tab) throw new Error('no Fluids tab');
    console.log('BEFORE', JSON.stringify(await pg.evaluate(()=>({sel:[...document.querySelectorAll('.sim-cats button')].filter(b=>b.getAttribute('aria-selected')==='true').map(b=>b.textContent), items:[...document.querySelectorAll('.sim-items .sim-item b')].map(x=>x.textContent)}))));
    console.log('TABHIT', JSON.stringify(await pg.evaluate(({x,y})=>{const e=document.elementFromPoint(x,y);return e?e.tagName+'.'+(e.getAttribute('class')||''):null}, tab)));
    await pg.mouse.click(tab.x, tab.y);
    console.log('MOUNTS', JSON.stringify(await pg.evaluate(()=>({cats:document.querySelectorAll('.sim-cats').length, pages:document.querySelectorAll('.sim-page').length, items:document.querySelectorAll('.sim-items').length, bay:document.querySelectorAll('.sim-bay-photo').length}))));
    console.log('DOMCLICK', JSON.stringify(await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-cats button')].find(x=>/Fluid/i.test(x.textContent));b.click();return {sel:[...document.querySelectorAll('.sim-cats button')].filter(y=>y.getAttribute('aria-selected')==='true').map(y=>y.textContent)}})));
    await wait2(400);
    console.log('DOMAFTER', JSON.stringify(await pg.evaluate(()=>({items:[...document.querySelectorAll('.sim-items .sim-item b')].map(x=>x.textContent)}))));
    console.log('AFTER', JSON.stringify(await pg.evaluate(()=>({sel:[...document.querySelectorAll('.sim-cats button')].filter(b=>b.getAttribute('aria-selected')==='true').map(b=>b.textContent), items:[...document.querySelectorAll('.sim-items .sim-item b')].map(x=>x.textContent)}))));
    for (let i=0;i<20;i++) { const ok = await pg.evaluate(() => [...document.querySelectorAll('.sim-items .sim-item b')].some(x=>/crystalloid/i.test(x.textContent))); if (ok) break; await wait2(150); }
    const a = await pg.evaluate(() => { const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>/crystalloid/i.test(x.textContent)); if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; });
    const z = await pg.evaluate(() => { const e=document.querySelector('.sim-hook'); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; });
    if (!a || !z) throw new Error('drag targets missing ' + JSON.stringify(await pg.evaluate(() => ({ cats: [...document.querySelectorAll('.sim-cats button')].map(x=>x.textContent), items: [...document.querySelectorAll('.sim-items .sim-item')].map(x=>x.querySelector('b')?.textContent) }))));
    await pg.mouse.move(a.x, a.y); await pg.mouse.down(); await wait2(150);
    for (let i=1;i<=12;i++){ await pg.mouse.move(a.x+(z.x-a.x)*i/12, a.y+(z.y-a.y)*i/12); await wait2(40); }
    await pg.mouse.up(); await wait2(1500);
    const hung = await pg.evaluate(() => !!document.querySelector('.sim-bag.on'));
    const log1 = await pg.evaluate(() => document.querySelector('.sim-log')?.innerText.replace(/\n/g,' '));
    console.log('BAG hung=' + hung + ' log=' + log1);
    if (!hung) throw new Error('the bag did not hang: ' + log1);
    await wait2(5000);
    await pg.screenshot({ path: '/tmp/cap-' + tag + '-up.png' });
    // take it down with a real click on the bag: the object leaves the hook and the infusion stops
    const box = await pg.evaluate(() => { const e=document.querySelector('.sim-bag.on'); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; });
    if (!box) throw new Error('bag vanished before take-down');
    await pg.mouse.click(box.x, box.y); await wait2(1000);
    const down = await pg.evaluate(() => ({ stillOn: !!document.querySelector('.sim-bag.on'), line: !!document.querySelector('.sim-line'), log: document.querySelector('.sim-log')?.innerText.replace(/\n/g,' ') }));
    console.log('BAGDOWN ' + JSON.stringify(down));
    if (down.stillOn || down.line) throw new Error('take-down did not remove the bag and line: ' + JSON.stringify(down));
    if (!/Bag taken down, infusion stopped/.test(down.log || '')) throw new Error('take-down not logged: ' + JSON.stringify(down));
  }
  if (phone) {
    const cdp = await pg.target().createCDPSession();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    console.log('FPS_4x', JSON.stringify(await fps(pg)));
    await pg.screenshot({ path: `/tmp/cap-${tag}.png` });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  } else {
    console.log('FPS', JSON.stringify(await fps(pg)));
    await pg.screenshot({ path: `/tmp/cap-${tag}.png` });
  }
  // every frame proves its own preconditions
  const pre = await pg.evaluate(() => {
    const img = document.querySelector('.sim-bay-photo');
    const blocked = [...document.querySelectorAll('.sim-modal')].some((m) => /Before you begin|Create your account/i.test(m.textContent)) || !!document.querySelector('.ng-overlay[data-open]');
    const nums = [...document.querySelectorAll('.sim-mon-nums .nm span, .sim-mon-nums .nm b')].map((e) => e.textContent);
    return { loaded: !!(img && img.naturalWidth > 0), blocked, placeholders: nums.filter((n) => n === '--' || n === '--/--').length, nums };
  });
  if (!pre.loaded || pre.blocked || pre.placeholders > 0) {
    throw new Error('frame preconditions failed: ' + JSON.stringify(pre));
  }
  console.log('preconditions ok', JSON.stringify(pre.nums));
  console.log('shot', tag);
  await pg.close();
}

await browser.close(); srv.close();
