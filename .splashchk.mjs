import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4995; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for(const vp of [{w:360,h:800},{w:1280,h:900}]){
  const pg=await b.newPage();
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:1,isMobile:vp.w<500,hasTouch:vp.w<500});
  await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded',timeout:60000});
  await wait(1600);
  const r=await pg.evaluate(()=>{
    const root=document.querySelector('#ng-intro');
    const sign=document.querySelector('#ng-intro .ngi-sign');
    const txt=(e)=>e?e.innerText.replace(/\s+/g,' ').trim():null;
    const rects=sign?Array.from(sign.getClientRects()).map(r=>[Math.round(r.width),Math.round(r.height)]):null;
    const cs=sign?getComputedStyle(sign):null;
    const c=document.createElement('canvas').getContext('2d');
    const sample=(txt(sign)||'').slice(0,12);
    c.font='20px "NG Signature"'; const wSig=c.measureText(sample).width;
    c.font='20px serif'; const wSerif=c.measureText(sample).width;
    const res=performance.getEntriesByType('resource').filter(x=>/ng-signature/.test(x.name)).map(x=>({start:Math.round(x.startTime),dur:Math.round(x.duration),size:x.transferSize}));
    const fcp=(performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime;
    return {on:!!root&&getComputedStyle(root).display!=='none', text:(txt(root)||'').slice(0,220), sign:txt(sign), signRects:rects, family:cs&&cs.fontFamily, wSig:Math.round(wSig*100)/100, wSerif:Math.round(wSerif*100)/100, fontLoaded:document.fonts.check('20px "NG Signature"'), fontRes:res, fcp:Math.round(fcp||0)};
  });
  console.log(vp.w, JSON.stringify(r));
  await pg.screenshot({path:`/downloads/splash-${vp.w}.png`});
  await pg.close();
}
await b.close(); srv.close();
