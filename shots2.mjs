import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{let p=path.join('dist',q.url==='/'?'index.html':q.url.split('?')[0]);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4199);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots2',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=async(pg,t)=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0);if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no '+t);await wait(400)};
for(const [k,v] of Object.entries({m:{width:390,height:844,deviceScaleFactor:2,isMobile:true},d:{width:1280,height:900,deviceScaleFactor:1}})){
  const pg=await b.newPage(); await pg.setViewport(v);
  await pg.goto('http://localhost:4199/',{waitUntil:'networkidle0'}); await wait(600);
  const snap=async n=>{await pg.screenshot({path:`/downloads/shots2/${k}-${n}.png`})};
  await snap('1-home');
  await pg.evaluate(()=>window.scrollTo(0,700)); await wait(300); await snap('1b-home-scroll');
  await pg.evaluate(()=>window.scrollTo(0,0));
  await click(pg,'Practice');
  await pg.evaluate(()=>document.querySelectorAll('.opt')[1].click()); await wait(200);
  await click(pg,'Check answer'); await wait(300); await snap('2-practice');
  await click(pg,'Mock'); await snap('3-mock-intro');
  await click(pg,'Full mock'); await wait(500);
  await pg.evaluate(()=>document.querySelectorAll('.opt')[0].click()); await wait(200); await snap('4-mock-run');
  await click(pg,'Progress'); await snap('5-progress');
  await pg.close();
}
await b.close(); srv.close();
console.log('ok');
