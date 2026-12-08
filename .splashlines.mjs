import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=5003; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for(const w of [360,640,1280]){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:800,deviceScaleFactor:1,isMobile:w<500,hasTouch:w<500});
  await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded',timeout:60000});
  await wait(500);
  const r=await pg.evaluate(()=>{
    const b=Array.from(document.querySelectorAll('#ng-intro b')).find(x=>/Abdullah Hassan/.test(x.textContent));
    if(!b) return {none:true};
    const lines=(el)=>{const out=[];const walk=(n)=>{if(n.nodeType===3&&n.textContent.trim()){const rg=document.createRange();rg.selectNodeContents(n);Array.from(rg.getClientRects()).forEach(r=>out.push([Math.round(r.x),Math.round(r.y),Math.round(r.width)]));}else n.childNodes.forEach(walk);};walk(el);return out;};
    const nameLines=lines(b);
    const parent=b.parentElement;
    const all=lines(parent);
    return {name:b.textContent.trim(), nameRect:[Math.round(b.getBoundingClientRect().width),Math.round(b.getBoundingClientRect().height)], nameLines, parentLines:all.slice(0,8), font:getComputedStyle(b).fontFamily.slice(0,20)};
  });
  console.log(w, JSON.stringify(r));
  await pg.close();
}
await b.close(); srv.close();
