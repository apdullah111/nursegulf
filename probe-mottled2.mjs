import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(5097);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5097/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1500);
await pg.screenshot({path:'/downloads/warm-t0.png'});
const tapCentre=async(sel,label)=>{const g=await pg.evaluate((sel)=>{const e=document.querySelector(sel); if(!e) return null; const r=e.getBoundingClientRect(); const cx=r.left+r.width/2, cy=r.top+r.height/2; const at=document.elementFromPoint(cx,cy); return {cx,cy,topmost:at?(at.className||at.tagName):'none',reach:!!at&&(at===e||e.contains(at))}},sel); if(!g) return label+':missing'; await pg.touchscreen.tap(g.cx,g.cy); await wait(700); return label+' reach='+g.reach+' topmost='+g.topmost;};
console.log('SPEED', await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.includes('4')); if(b){b.click(); return '4x'} return 'none'}));
if(!(await pg.evaluate(()=>document.querySelector('.sim-shelf')?.classList.contains('open')))){ await (await pg.$('.sim-cabtab')).tap(); await wait(800); }
console.log(await tapCentre('.sim-cell .sim-item','tile'));
await pg.evaluate(()=>{const row=document.querySelector('.sim-dests'); if(row) row.scrollIntoView({block:'center'});}); await wait(600);
console.log('SCROLLED', JSON.stringify(await pg.evaluate(()=>{const row=document.querySelector('.sim-dests'); const r=row.getBoundingClientRect(); return {top:Math.round(r.top),bottom:Math.round(r.bottom),scrollY:Math.round(window.scrollY)}})));
const dests=await pg.evaluate(()=>[...document.querySelectorAll('.sim-dests button')].map(x=>{const r=x.getBoundingClientRect(); const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return {txt:x.textContent.trim().slice(0,16), reach:!!at&&(at===x||x.contains(at)), topmost:at?(at.className||at.tagName):'none'}}));
console.log('DESTS', JSON.stringify(dests).slice(0,300));
const first=dests[0];
if(first && first.reach){ const g=await pg.evaluate(()=>{const x=document.querySelector('.sim-dests button'); const r=x.getBoundingClientRect(); return {cx:r.left+r.width/2, cy:r.top+r.height/2}}); await pg.touchscreen.tap(g.cx,g.cy); await wait(900); }
console.log('PUMP LOADED', await pg.evaluate(()=>document.querySelectorAll('.sim-pump.loaded').length));
if(await pg.evaluate(()=>document.querySelector('.sim-shelf')?.classList.contains('open'))){ await (await pg.$('.sim-cabtab')).tap(); await wait(600); }
const go=await pg.evaluate(()=>{const g=[...document.querySelectorAll('.sim-pump-go')]; if(!g.length) return {n:0}; const x=g[0]; const r=x.getBoundingClientRect(); const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return {n:g.length, txt:x.textContent, reach:!!at&&(at===x||x.contains(at))}});
console.log('GO', JSON.stringify(go));
if(go.n){ const g=await pg.evaluate(()=>{const x=document.querySelector('.sim-pump-go'); const r=x.getBoundingClientRect(); return {cx:r.left+r.width/2, cy:r.top+r.height/2}}); await pg.touchscreen.tap(g.cx,g.cy); await wait(1200); }
console.log('LEDS ON', await pg.evaluate(()=>document.querySelectorAll('.sim-pump-led.on').length));
await wait(40000);
const ex=await pg.evaluate(()=>{const e=document.querySelector('.sim-examine'); const r=e.getBoundingClientRect(); const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return {cx:r.left+r.width/2, cy:r.top+r.height/2, reach:!!at&&(at===e||e.contains(at))}});
console.log('EXAMINE reach', ex.reach);
await pg.touchscreen.tap(ex.cx,ex.cy); await wait(900);
console.log('PANEL', await pg.evaluate(()=>{const p=document.querySelector('.sim-exam'); return p?[...p.querySelectorAll('div,li')].map(x=>x.textContent.trim()).filter(t=>t&&t.length<60).slice(0,18).join(' | '):'nopanel'}));
await pg.screenshot({path:'/downloads/mottled-map65.png'});
await b.close(); srv.close(); process.exit(0);
