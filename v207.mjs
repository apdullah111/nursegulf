import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4905;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  await pg.goto(`http://localhost:${PORT}/nursegulf/pathway/snle/`,{waitUntil:'domcontentloaded'}); await wait(1400);
  await pg.evaluate(()=>{const el=[...document.querySelectorAll('h3')].find(x=>/Failing, retaking/.test(x.textContent||'')); el?.scrollIntoView({block:'start'}); window.scrollBy(0,-70);});
  await wait(400);
  await pg.screenshot({path:`/downloads/final3/fix-attempts-${tag}.png`});
  await pg.goto(`http://localhost:${PORT}/nursegulf/pathway/egypt/`,{waitUntil:'domcontentloaded'}); await wait(1400);
  await pg.evaluate(()=>{const el=[...document.querySelectorAll('h3')].find(x=>/attestation chain/.test(x.textContent||'')); el?.scrollIntoView({block:'start'}); window.scrollBy(0,-70);});
  await wait(400);
  await pg.screenshot({path:`/downloads/final3/fix-attestation-${tag}.png`});
  await pg.close();
}
await b.close(); srv.close();
