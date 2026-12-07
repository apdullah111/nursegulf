import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FILES={
  '/courses/index.json':'/tmp/fixture-courses.json',
  '/events/index.json':'/tmp/fixture-events.json',
  '/diplomas/index.json':'/tmp/fixture-diplomas.json',
};
const seen=[];
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  seen.push(u);
  if(Object.prototype.hasOwnProperty.call(FILES,u)){
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u]));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4368);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
pg.on('requestfailed',r=>console.log('REQFAIL',r.url(),r.failure()?.errorText));
pg.on('response',r=>{ if(r.url().includes('index.json')) console.log('RESP',r.url(),r.status()); });
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4368/#/diplomas',{waitUntil:'networkidle0'}); await wait(1500);
console.log('FETCH',JSON.stringify(await pg.evaluate(async()=>{const r=await fetch('diplomas/index.json',{cache:'no-store'}); const j=await r.json().catch(()=>null); return {status:r.status, keys:j?Object.keys(j):null, n:j?.diplomas?.length};})));
console.log('DOM',JSON.stringify(await pg.evaluate(()=>({tabs:[...document.querySelectorAll('.sec-tabs button')].map(b=>b.innerText.replace(/\n/g,' ')),cards:document.querySelectorAll('.sch-card').length,h1:document.querySelector('h1')?.innerText}))));
console.log('REQUESTS',JSON.stringify(seen.filter(x=>x.includes('index.json'))));
await b.close(); srv.close();
