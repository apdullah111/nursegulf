/* Every tappable thing on the sim page at 360, measured. The rule: nothing a thumb has to hit
   may be under 44 px in either direction, and nothing may sit outside the viewport. */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR=process.argv[2]||'dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4911);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4911/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1200);

const SEL = 'button, a[href], input, select, [role="tab"], [data-drop], .sim-grip';
const audit = async (state) => pg.evaluate((sel, state) => {
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;              // not rendered
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 34);
    out.push({ state, label, tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().split(' ')[0],
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      offscreen: r.right > 360.5 || r.left < -0.5 });
  }
  return out;
}, SEL, state);

const all = [];
all.push(...await audit('bay'));
await (await pg.$('.sim-cabtab')).tap(); await wait(400);
all.push(...await audit('cupboard'));
/* vent on */
const vs = await pg.evaluateHandle(() => [...document.querySelectorAll('.sim-vent button')].find(b => /Start/.test(b.textContent)));
if (vs.asElement()) { await vs.asElement().tap(); await wait(600); }
all.push(...await audit('vent on'));
const seen = new Map();
for (const r of all) { const k = r.cls + '|' + r.label + '|' + r.tag; const p = seen.get(k); if (!p || r.h < p.h) seen.set(k, r); }
/* the gap matters as much as the size: a page of 44 px targets that all touch is a page a
   thumb still picks wrong on. Edge-to-edge distance between neighbours, smallest first. */
const gaps = [];
for (const st of new Set(all.map((r) => r.state))) {
  const rs = all.filter((r) => r.state === st);
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const a = rs[i], c = rs[j];
    /* a control inside another is not a neighbour: skip containment, or every button
       reports a 0 px gap against its own text span */
    const inside = (p, q) => p.x <= q.x && p.y <= q.y && p.x + p.w >= q.x + q.w && p.y + p.h >= q.y + q.h;
    if (inside(a, c) || inside(c, a)) continue;
    const dx = Math.max(0, Math.max(a.x - (c.x + c.w), c.x - (a.x + a.w)));
    const dy = Math.max(0, Math.max(a.y - (c.y + c.h), c.y - (a.y + a.h)));
    const d = Math.hypot(dx, dy);
    if (d < 40) gaps.push({ d: +d.toFixed(1), a: a.label, b: c.label, state: st });
  }
}
gaps.sort((p, q) => p.d - q.d);
const rows = [...seen.values()].sort((a, b) => a.h - b.h);
const bad = rows.filter(r => r.h < 44 || r.w < 44 || r.offscreen);
console.log('MEASURED ' + rows.length + ' interactive elements across 3 states; ' + bad.length + ' below 44 px or off-screen');
for (const r of rows.slice(0, 30)) console.log(String(r.h).padStart(3) + 'x' + String(r.w).padEnd(4) + ' ' + (r.h < 44 || r.w < 44 ? 'FAIL' : ' ok ') + ' [' + r.state + '] ' + r.cls + ' · ' + r.label);
console.log('SMALLEST GAPS');
for (const g of gaps.slice(0, 6)) console.log(String(g.d).padStart(5) + ' px  [' + g.state + '] ' + g.a + '  <->  ' + g.b);
console.log('CLOSEST ' + JSON.stringify(gaps[0] || null));
await b.close(); srv.close();
