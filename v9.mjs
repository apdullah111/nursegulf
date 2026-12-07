import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4224);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots12',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const shot=n=>pg.screenshot({path:`/downloads/shots12/${n}.png`});
const D={width:1280,height:900,deviceScaleFactor:1};
const M={width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true};
await pg.setViewport(D);
await pg.goto('http://localhost:4224/'); await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4224/#/home',{waitUntil:'networkidle0'}); await wait(1600);
await shot('d-home'); await pg.setViewport(M); await wait(900); await shot('m-home');
await pg.setViewport(D); await pg.goto('http://localhost:4224/#/learn',{waitUntil:'networkidle0'}); await wait(1200); await shot('d-study');
await pg.setViewport(M); await wait(800); await shot('m-study');
await pg.setViewport(D); await pg.goto('http://localhost:4224/#/practice/all',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>document.querySelectorAll('.iv-opt')[1]?.click()); await wait(200);
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Check'));b?.click()}); await wait(800);
await shot('d-practice'); await pg.setViewport(M); await wait(800); await shot('m-practice');
// answer a few more for progress data
await pg.setViewport(D);
for(let i=0;i<6;i++){ await pg.evaluate(()=>{document.querySelectorAll('.iv-opt')[0]?.click()}); await wait(120); await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Check'));b?.click()}); await wait(150); await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Next|Skip/i.test(x.textContent));b?.click()}); await wait(400); }
await pg.goto('http://localhost:4224/#/progress',{waitUntil:'networkidle0'}); await wait(1500); await shot('d-progress');
await pg.setViewport(M); await wait(900); await shot('m-progress');
// short mock for a result screen
await pg.setViewport(D);
const ids='nclex-0008,nclex-0007,nclex-0009,nclex-0001,gulf-0251';
await pg.goto('http://localhost:4224/?item='+ids+'#/mock',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click()}); await wait(1000);
for(let i=0;i<5;i++){
  await pg.evaluate(()=>{document.querySelectorAll('.ex-shell .iv-opt')[0]?.click(); const s=document.querySelector('.bt-chip'); s?.click();});
  await wait(150);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-nav button')].find(x=>['Next','Submit exam'].includes(x.textContent.trim()));b?.click()});
  await wait(300);
  await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click()); await wait(300);
}
await wait(1200); await shot('d-results'); await pg.setViewport(M); await wait(900); await shot('m-results');
// SNLE exam shell (plain, generic)
await pg.setViewport(D);
await pg.goto('http://localhost:4224/?item=gulf-0251,gulf-0252#/mock',{waitUntil:'networkidle0'}); await wait(800);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click()}); await wait(1000);
await shot('d-snle-exam');
await pg.setViewport(M); await wait(600); await shot('m-snle-exam');
await b.close(); srv.close(); console.log('done');
