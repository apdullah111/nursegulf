import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4999; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for(const vp of [{w:360,h:800},{w:1280,h:900}]){
  const pg=await b.newPage();
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:1,isMobile:vp.w<500,hasTouch:vp.w<500});
  await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded',timeout:60000});
  for(const t of [900,2200]){
    await wait(t===900?900:1300);
    const st=await pg.evaluate(()=>{const r=document.querySelector('#ng-intro'); const cs=r?getComputedStyle(r):null; return {display:cs&&cs.display,opacity:cs&&cs.opacity,z:cs&&cs.zIndex,cls:document.documentElement.className};});
    console.log(vp.w,t,JSON.stringify(st));
    await pg.screenshot({path:`/downloads/intro-${vp.w}-${t}.png`});
  }
  await pg.close();
}
await b.close(); srv.close();
