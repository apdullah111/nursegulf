import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4979;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const vp of [{w:360,h:800,n:'360'},{w:1280,h:900,n:'1280'}]) {
  const pg=await b.newPage();
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:2,isMobile:vp.w<500,hasTouch:vp.w<500});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(1200);
  const before = await pg.evaluate(()=>{const e=document.querySelector('.sim-begin'); const r=e.getBoundingClientRect(); return {beginVisible:r.top>=0&&r.bottom<=innerHeight, y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height)};});
  console.log(vp.n,'ONLOAD',JSON.stringify(before));
  await pg.screenshot({path:`/tmp/enter-${vp.n}-0.png`});
  // the briefing is still there, behind the disclosure
  await pg.evaluate(()=>{const d=document.querySelector('.sim-more'); if(d) d.open=true;});
  await wait(300);
  console.log(vp.n,'DETAIL',JSON.stringify(await pg.evaluate(()=>({open:document.querySelector('.sim-more')?.open, contract:!!document.querySelector('.sim-contract'), objs:document.querySelectorAll('.sim-objs li').length, sup:!!document.querySelector('.sim-sup'), scrolls:document.querySelector('.sim-mscroll').scrollHeight>document.querySelector('.sim-mscroll').clientHeight}))));
  await pg.screenshot({path:`/tmp/enter-${vp.n}-1.png`});
  // a real click on Begin
  const box = await pg.evaluate(()=>{const e=document.querySelector('.sim-begin'); const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(box.x, box.y); await wait(1200);
  console.log(vp.n,'AFTER',JSON.stringify(await pg.evaluate(()=>({modal:!!document.querySelector('.sim-modal'), bay:!!document.querySelector('.sim-bay-photo'), nums:[...document.querySelectorAll('.sim-mon-nums .nm')].map(e=>e.textContent.trim()).slice(0,3)}))));
  await pg.screenshot({path:`/tmp/enter-${vp.n}-2.png`});
  await pg.close();
}
await b.close(); srv.close();
