import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4902;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const H=`http://localhost:${PORT}/nursegulf`;
const errs=[];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(tag+':'+e.message));
  await pg.goto(`${H}/`,{waitUntil:'domcontentloaded'}); await wait(1600);
  // hub via the nav, then into a page, then back
  await pg.evaluate(()=>{[...document.querySelectorAll('button,a')].find(x=>/^Pathways$/.test((x.textContent||'').trim()))?.click();});
  await wait(900);
  const hub=await pg.evaluate(()=>({path:location.pathname, h1:(document.querySelector('h1')||{}).textContent?.slice(0,20)}));
  await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(x=>/Open/.test(x.textContent||'')&&/Saudi/.test(x.closest('article,div')?.textContent||''))?.click();});
  await wait(900);
  const page=await pg.evaluate(()=>({path:location.pathname, h1:(document.querySelector('h1')||{}).textContent?.slice(0,26)}));
  await pg.goBack(); await wait(800);
  const back=await pg.evaluate(()=>({path:location.pathname, h1:(document.querySelector('h1')||{}).textContent?.slice(0,20)}));
  await pg.goto(`${H}/pathway/india`,{waitUntil:'domcontentloaded'}); await wait(1200);
  await pg.evaluate(()=>{history.back();}); await wait(900);
  console.log(tag, JSON.stringify({hub, page, back, afterHistoryBack:await pg.evaluate(()=>location.pathname)}));
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,3)));
await b.close(); srv.close();
