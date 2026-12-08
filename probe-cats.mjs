import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR=process.argv[2]||'dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4922);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4922/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1300);
await (await pg.$('.sim-cabtab')).tap(); await wait(400);
const geom=await pg.evaluate(()=>{
  const row=document.querySelector('.sim-cats');
  const r=row.getBoundingClientRect();
  const cs=getComputedStyle(row);
  return {clientW:row.clientWidth, scrollW:row.scrollWidth, rowX:Math.round(r.x), rowY:Math.round(r.y), rowW:Math.round(r.width),
    overflowX:cs.overflowX, mask:cs.maskImage||cs.webkitMaskImage||'none', scrollLeft:row.scrollLeft,
    tabs:[...row.querySelectorAll('button')].map(b=>{const q=b.getBoundingClientRect();return {t:b.textContent.trim().slice(0,14), left:Math.round(q.left), right:Math.round(q.right), w:Math.round(q.width)}})};
});
console.log('GEOM', JSON.stringify(geom));
const box=await pg.evaluate(()=>{
  const row=document.querySelector('.sim-cats'); const b1=row.querySelector('button');
  const shelf=document.querySelector('.sim-shelf');
  return {rowH:Math.round(row.getBoundingClientRect().height), btnH:Math.round(b1.getBoundingClientRect().height),
    shelfH:Math.round(shelf.getBoundingClientRect().height), shelfScroll:shelf.scrollHeight, shelfClient:shelf.clientHeight,
    catsOverflow:Math.round(row.getBoundingClientRect().bottom)-Math.round(shelf.getBoundingClientRect().bottom)};
});
console.log('BOXES', JSON.stringify(box));
/* a thumb drag on the row, then read scrollLeft again */
const rowBox=await pg.evaluate(()=>{const r=document.querySelector('.sim-cats').getBoundingClientRect();return {y:r.y,h:r.height}});
const y=rowBox.y+rowBox.h/2;
console.log('ROW', JSON.stringify(rowBox));
await pg.touchscreen.touchStart(300,y);
for(let i=1;i<=8;i++){ await pg.touchscreen.touchMove(300-260*i/8, y); await wait(30); }
await pg.touchscreen.touchEnd(); await wait(500);
const after=await pg.evaluate(()=>{const row=document.querySelector('.sim-cats');return {scrollLeft:Math.round(row.scrollLeft), last:row.lastElementChild.textContent.trim().slice(0,20), lastRight:Math.round(row.lastElementChild.getBoundingClientRect().right)}});
console.log('AFTER THUMB DRAG', JSON.stringify(after));
/* can the last tab be tapped once it is scrolled into view? */
const lastTap=await pg.evaluate(async()=>{
  const row=document.querySelector('.sim-cats'); const last=row.lastElementChild;
  last.scrollIntoView({inline:'end', block:'nearest'}); await new Promise(r=>setTimeout(r,300));
  return {right:Math.round(last.getBoundingClientRect().right), visible:last.getBoundingClientRect().right<=360};
});
console.log('LAST TAB IN VIEW', JSON.stringify(lastTap));
const h=await pg.evaluateHandle(()=>document.querySelector('.sim-cats').lastElementChild);
await h.asElement().tap(); await wait(500);
console.log('AFTER TAP', JSON.stringify(await pg.evaluate(()=>({on:document.querySelector('.sim-cats button.on')?.textContent.trim().slice(0,20), items:[...document.querySelectorAll('.sim-items .sim-item:not(.empty)')].map(x=>x.textContent.trim().slice(0,18))}))));
await pg.screenshot({path:'/tmp/cats-360.png'});
await b.close(); srv.close();
