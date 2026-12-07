import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4291);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots21/';
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4291/#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
const opened=await pg.evaluate(()=>{
  const sec=[...document.querySelectorAll('.sch-group-sec')].find(s=>s.querySelector('.sch-h.blocked'));
  const card=sec?.querySelector('.sch-card'); card?.click(); return !!card;
});
await wait(600);
console.log('opened blocked card:',opened,'detail:',await pg.evaluate(()=>({h1:document.querySelector('.sch-detail h1')?.innerText, check:document.querySelector('.sch-elig-check')?.innerText.replace(/\n/g,' | ').slice(0,160)})));
await pg.screenshot({path:out+'elig-detail-blocked-1280.png'});
await b.close(); srv.close();
