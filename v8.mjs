import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4223);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots11',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:1280,height:860});
const shot=n=>pg.screenshot({path:`/downloads/shots11/${n}.png`});
const ids='gulf-0251,nclex-0008,nclex-0007,nclex-0009,nclex-0002,nclex-0001';
await pg.goto('http://localhost:4223/?item='+ids+'#/mock',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4223/?item='+ids+'#/mock',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click()});
await wait(1200);
const next=async()=>{await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-nav button')].find(x=>x.textContent.trim()==='Next');b?.click()});await wait(500)};
const names=['mcq','matrix','bowtie','cloze','case','highlight'];
for(const n of names){
  const info=await pg.evaluate(()=>({head:document.querySelector('.ex-top-right')?.textContent,body:(document.querySelector('.ex-main')?.textContent||'').slice(0,80)}));
  console.log(n, JSON.stringify(info).slice(0,160));
  await shot('d-'+n);
  if(n==='mcq'||n==='case'){ await pg.setViewport({width:390,height:844,deviceScaleFactor:2}); await wait(500); await shot('m-'+n); await pg.setViewport({width:1280,height:860}); await wait(300); }
  if(n!=='highlight') await next();
}
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-nav button')].find(x=>x.textContent.trim()==='Review');b?.click()});
await wait(700); await shot('d-review');
await pg.setViewport({width:390,height:844,deviceScaleFactor:2}); await wait(500); await shot('m-review');
await b.close(); srv.close();
