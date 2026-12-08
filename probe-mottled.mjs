import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(5093);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5093/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1400);
// speed
const sp=await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.includes('4')); if(b){b.click(); return b.textContent} return 'none'});
console.log('SPEED', sp);
// load noradrenaline into a pump
const cab=await pg.evaluate(()=>!!document.querySelector('.sim-shelf')?.classList.contains('open'));
if(!cab){ await (await pg.$('.sim-cabtab')).tap(); await wait(700); }
const load=await pg.evaluate(()=>{const cells=[...document.querySelectorAll('.sim-cell')]; const c=cells.find(x=>/Noradrenaline/i.test(x.textContent)); if(!c) return {err:'nocell', have:cells.map(x=>x.textContent.slice(0,18))};
  const b=[...c.querySelectorAll('.sim-dests button')][0]; if(!b) return {err:'nodest'}; b.click(); return {ok:true, dest:b.textContent.trim()}});
console.log('LOAD', JSON.stringify(load).slice(0,160)); await wait(900);
const start=await pg.evaluate(()=>{const g=[...document.querySelectorAll('.sim-pump-go')]; const on=g.find(x=>/Start/i.test(x.textContent)); if(!on) return {err:'nogo', n:g.length}; on.click(); return {ok:true}});
console.log('START', JSON.stringify(start)); await wait(1200);
console.log('LED', await pg.evaluate(()=>document.querySelectorAll('.sim-pump-led.on').length));
await wait(38000);
const g=await pg.evaluate(()=>{const e=document.querySelector('.sim-examine'); const r=e.getBoundingClientRect(); return {cx:r.left+r.width/2, cy:r.top+r.height/2, topmost:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.className}});
console.log('EXAMINE', JSON.stringify(g));
await pg.touchscreen.tap(g.cx,g.cy); await wait(900);
const panel=await pg.evaluate(()=>{const p=document.querySelector('.sim-exam'); if(!p) return 'nopanel';
  return [...p.querySelectorAll('li,div')].map(x=>x.textContent.trim()).filter(t=>t&&t.length<70).slice(0,24).join(' | ')});
console.log('PANEL', panel);
await pg.screenshot({path:'/downloads/mottled-map65.png'});
await b.close(); srv.close(); process.exit(0);
