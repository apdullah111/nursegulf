import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4304);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots23/';
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4304/#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
await pg.click('.jobs-field-kw input'); await pg.type('.jobs-field-kw input','KAUST',{delay:40}); await wait(600);
console.log('search cards',JSON.stringify(await pg.evaluate(()=>({cards:[...document.querySelectorAll('.sch-card h3')].map(h=>h.innerText),count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')}))));
await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(600);
console.log('KAUST detail',JSON.stringify(await pg.evaluate(()=>({
  h1:document.querySelector('.sch-detail h1')?.innerText,
  field:[...document.querySelectorAll('.sch-fact')].find(f=>/^FIELD OF STUDY/i.test(f.innerText))?.innerText.replace(/\n/g,' | '),
  badges:[...document.querySelectorAll('.sch-badges .tag')].map(x=>x.innerText),
}))));
await pg.screenshot({path:out+'health-detail-1280.png',fullPage:true});
await b.close(); srv.close();
