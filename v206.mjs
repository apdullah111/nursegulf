import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4904;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const H=`http://localhost:${PORT}/nursegulf`;
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setJavaScriptEnabled(false); await pg.setViewport({width:w,height:h});
  for (const start of ['/pathway/snle/','/pathways/']) {
    await pg.goto(`${H}${start}`,{waitUntil:'domcontentloaded'}); await wait(400);
    const nav=await pg.evaluate(()=>({links:[...document.querySelectorAll('.pw-snav a')].map(a=>a.getAttribute('href')+'|'+(a.textContent||'').trim()), title:document.title.slice(0,30)}));
    console.log(tag, start.padEnd(15), JSON.stringify(nav));
  }
  // click through with scripts off: hub -> SNLE, then SNLE -> India
  await pg.goto(`${H}/pathways/`,{waitUntil:'domcontentloaded'}); await wait(400);
  await pg.evaluate(()=>{[...document.querySelectorAll('.pw-snav a')].find(a=>/Saudi SNLE/.test(a.textContent||''))?.click();});
  await wait(600);
  const one=await pg.evaluate(()=>({path:location.pathname, title:document.title.slice(0,34), h1:(document.querySelector('h1')||{}).textContent?.slice(0,30)}));
  await pg.evaluate(()=>{[...document.querySelectorAll('.pw-snav a')].find(a=>/India/.test(a.textContent||''))?.click();});
  await wait(600);
  const two=await pg.evaluate(()=>({path:location.pathname, title:document.title.slice(0,34), h1:(document.querySelector('h1')||{}).textContent?.slice(0,30)}));
  console.log(tag, 'clickthrough', JSON.stringify({one,two}));
  await pg.screenshot({path:`/downloads/final3/nojs-nav-${tag}.png`});
  await pg.close();
}
await b.close(); srv.close();
