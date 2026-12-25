/* the cannula hub as drawn, at 360. The harness sets .in on the hub group so the screenshot
   shows the sited state without walking the whole cupboard flow; the app sets that class
   itself from cannulaIn, which this change does not touch. */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4905);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:3,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4905/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1200);
const info=await pg.evaluate(()=>{
  const g=document.querySelector('.sim-hub'); g.classList.add('in');
  const r=g.querySelector('.sim-hub-in rect'); const cs=getComputedStyle(r); const bb=r.getBoundingClientRect();
  return {fill:cs.fill, opacity:getComputedStyle(g.querySelector('.sim-hub-in')).opacity, w:+bb.width.toFixed(1), h:+bb.height.toFixed(1), cx:Math.round(bb.x+bb.width/2), cy:Math.round(bb.y+bb.height/2)};
});
console.log('HUB-IN', JSON.stringify(info));
const clip={x:Math.max(0,info.cx-70), y:Math.max(0,info.cy-70), width:140, height:140};
await pg.screenshot({path:'/tmp/hub-zoom-360.png', clip});
await pg.screenshot({path:'/tmp/bay-hub-360.png'});
await b.close(); srv.close();
