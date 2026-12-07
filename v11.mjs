import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4226);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
const ids='nclex-0008,nclex-0007,nclex-0009,nclex-0001,gulf-0251';
await pg.goto('http://localhost:4226/?item='+ids+'#/mock',{waitUntil:'networkidle0'}); await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4226/?item='+ids+'#/mock',{waitUntil:'networkidle0'}); await wait(800);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click()}); await wait(900);
for(let i=0;i<5;i++){
  await pg.evaluate(()=>{document.querySelectorAll('.ex-shell .iv-opt')[0]?.click(); document.querySelector('.bt-chip')?.click();});
  await wait(120);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-nav button')].find(x=>['Next','Submit exam'].includes(x.textContent.trim()));b?.click()});
  await wait(280);
  await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click()); await wait(280);
}
await wait(1400);
await pg.screenshot({path:'/downloads/shots12/d-results.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(800);
await pg.screenshot({path:'/downloads/shots12/m-results.png'});
await b.close(); srv.close(); console.log('ok');
