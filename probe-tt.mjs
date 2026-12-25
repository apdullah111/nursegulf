import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4922);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const W of [360,390]) {
  const pg=await b.newPage(); await pg.setViewport({width:W,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await pg.goto('http://127.0.0.1:4922/nursegulf/sim/',{waitUntil:'load'});
  await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1000);
  for (const sel of ['.sim-mon','.sim-mon-tap','.nm','[aria-label*="limit" i]']) { try { const e=await pg.$(sel); if(e){ await e.tap(); await wait(500);} } catch {} }
  const lim = await pg.evaluate(()=>{const c=document.querySelector('.sim-monctl'); const lims=document.querySelectorAll('.mc-lim'); return {monctl:!!c, monctlBtns:c?c.querySelectorAll('button').length:0, limBlocks:lims.length, limBtns:[...document.querySelectorAll('.mc-lim button')].map(b=>{const r=b.getBoundingClientRect(); return Math.round(r.width)+'x'+Math.round(r.height)})}});
  const limOld = [] && await pg.evaluate(()=>[...document.querySelectorAll('.sim-monctl .mc-lim button')].map(b=>{const r=b.getBoundingClientRect(); return Math.round(r.width)+'x'+Math.round(r.height)}));
  await (await pg.$('.sim-cabtab')).tap(); await wait(700);
  const rows = await pg.evaluate(()=>{
    const r=(s)=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return Math.round(b.width)+'x'+Math.round(b.height)};
    const btns=[...document.querySelectorAll('.sim-cats button')].map(b=>{const x=b.getBoundingClientRect(); return Math.round(x.height)});
    return {wrap:r('.sim-cats-wrap'), cats:r('.sim-cats'), minBtnH:Math.min(...btns), maxBtnH:Math.max(...btns)};
  });
  console.log('W='+W, 'monctl', JSON.stringify(lim), 'cats', JSON.stringify(rows));
  await pg.close();
}
await b.close(); srv.close();
