import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4916);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4916/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1000);
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/lines and access/i.test(b.textContent)); if(t) t.click()});
await wait(600);
const measure = () => pg.evaluate(()=>{
  const cell=[...document.querySelectorAll('.sim-cell')].find(c=>/cannula/i.test(c.textContent));
  if(!cell) return {err:'no cannula cell'};
  const sc=cell.closest('.sim-drawer,.sim-shelf,.sim-body,[class*=scroll]') || document.body;
  let el=cell.parentElement, box=null;
  while(el && el!==document.body){ const o=getComputedStyle(el).overflowY; if(o==='auto'||o==='scroll'){box=el;break} el=el.parentElement }
  box=box||sc;
  const br=box.getBoundingClientRect();
  const r=(s)=>{const e=cell.querySelector(s)||document.querySelector(s); if(!e) return null; const x=e.getBoundingClientRect(); return {top:Math.round(x.top),bottom:Math.round(x.bottom),h:Math.round(x.height)}};
  return {viewport:Math.round(br.height), scrollH:Math.round(box.scrollHeight), scrollTop:Math.round(box.scrollTop),
          give:r('.sim-give'), dest:r('.sim-dest'), card:r('.sim-gc'), destVisible: (()=>{const e=cell.querySelector('.sim-dest'); if(!e) return null; const x=e.getBoundingClientRect(); return x.top>=br.top-1 && x.bottom<=br.bottom+1})()};
});
const before = await measure(); console.log('CLOSED', JSON.stringify(before));
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); c.querySelector('.sim-give').click()});
await wait(700);
const after = await measure(); console.log('OPEN  ', JSON.stringify(after));
console.log('CARD HEIGHT', after.card ? after.card.h : 'none', '| drawer scrollH', before.scrollH, '->', after.scrollH);
await pg.screenshot({path:'/tmp/g-card-360.png'});
const el=await pg.$('.sim-gc'); if(el) await el.screenshot({path:'/tmp/g-card-only.png'});
await b.close(); srv.close();
