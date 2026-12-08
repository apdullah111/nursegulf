import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4971;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const vp of [{w:360,h:800,n:'360'},{w:1280,h:900,n:'1280'}]) {
  const pg=await b.newPage();
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:1,isMobile:vp.w<500,hasTouch:vp.w<500});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(800);
  await pg.evaluate(()=>document.querySelector('.sim-begin').click()); await wait(1200);
  await pg.evaluate(()=>{const c=document.querySelector('.ng-overlay[data-open] [aria-label="Close"]'); if(c)c.click();}); await wait(800);
  const out = await pg.evaluate(()=>{
    const R=(s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)};};
    const img=document.querySelector('.sim-bay-photo');
    const cs=img?getComputedStyle(img):null;
    return {bay:R('.sim-bay'), svg:R('.sim-svg'), bag:R('.sim-bag'), hub:R('.sim-hub'), hook:R('.sim-hook'), photo:R('.sim-bay-photo'), natural:img?[img.naturalWidth,img.naturalHeight]:null, fit:cs?cs.objectFit:null, pos:cs?cs.objectPosition:null, stage:R('.sim-stage'), page:R('.sim-page'), scrollH:document.documentElement.scrollHeight};
  });
  console.log(vp.n, JSON.stringify(out));
  await pg.close();
}
await b.close(); srv.close();
