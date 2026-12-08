import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4997; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:1,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded',timeout:60000});
await wait(1600);
console.log(JSON.stringify(await pg.evaluate(()=>{
  const root=document.querySelector('#ng-intro');
  const els=Array.from(root.querySelectorAll('*')).filter(e=>/Abdullah Hassan/.test(e.textContent)&&e.children.length===0);
  return els.map(e=>({tag:e.tagName,cls:e.className,font:getComputedStyle(e).fontFamily,size:getComputedStyle(e).fontSize,txt:e.textContent.trim().slice(0,60)}));
})));
await b.close(); srv.close();
