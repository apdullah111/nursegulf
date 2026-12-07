import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.xml':'application/xml','.txt':'text/plain','.woff2':'font/woff2','.png':'image/png'};
const PORT=Number(process.argv[2]||4901);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')) { const idx=path.join('dist',u,'index.html'); if(send(idx))return; }
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const H=`http://localhost:${PORT}/nursegulf`;
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const off=await b.newPage(); await off.setJavaScriptEnabled(false); await off.setViewport({width:w,height:h});
  await off.goto(`${H}/pathway/snle/`,{waitUntil:'domcontentloaded'}); await wait(500);
  const info=await off.evaluate(()=>({title:document.title, h1:(document.querySelector('h1')||{}).textContent?.slice(0,50), chars:(document.body.innerText||'').replace(/\s+/g,' ').trim().length, secs:document.querySelectorAll('.pw-sec').length, canon:(document.querySelector('link[rel=canonical]')||{}).href}));
  await off.screenshot({path:`/downloads/final3/nojs-snle-${tag}.png`});
  console.log('JS OFF', tag, JSON.stringify(info));
  await off.close();

  const on=await b.newPage(); await on.setViewport({width:w,height:h});
  const errs=[]; on.on('pageerror',e=>errs.push(e.message));
  await on.goto(`${H}/pathway/snle/`,{waitUntil:'domcontentloaded'}); await wait(1800);
  console.log('JS ON ', tag, JSON.stringify(await on.evaluate(()=>({title:document.title.slice(0,40), h1:(document.querySelector('h1')||{}).textContent?.slice(0,30), secs:document.querySelectorAll('.pw-sec').length, nav:!!document.querySelector('.tabs, nav')}))), 'errs', JSON.stringify(errs.slice(0,2)));
  await on.close();
}
await b.close(); srv.close();
