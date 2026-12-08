import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=5001; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:1,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded',timeout:60000});
await wait(700);
console.log(JSON.stringify(await pg.evaluate(()=>{
  const r=document.querySelector('#ng-intro');
  if(!r) return {none:true};
  const rect=r.getBoundingClientRect();
  const chain=[]; let e=r;
  while(e&&e!==document.documentElement){ const cs=getComputedStyle(e); if(cs.transform!=='none'||cs.filter!=='none'||cs.willChange!=='auto'||cs.contain!=='none') chain.push({tag:e.tagName,cls:String(e.className).slice(0,26),tf:cs.transform.slice(0,24)}); e=e.parentElement; }
  const t=document.elementFromPoint(180,400);
  return {rect:[Math.round(rect.x),Math.round(rect.y),Math.round(rect.width),Math.round(rect.height)], opacity:getComputedStyle(r).opacity, bg:getComputedStyle(r).backgroundColor, chain, top:t?(t.className||t.tagName):null};
})));
await pg.screenshot({path:'/downloads/intro-360-700.png'});
await b.close(); srv.close();
