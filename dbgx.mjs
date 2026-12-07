import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4214);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4214/?item=gulf-0001#/practice/all',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4214/?item=gulf-0001#/practice/all',{waitUntil:'networkidle0'});
await new Promise(r=>setTimeout(r,900));
await pg.evaluate(()=>document.querySelectorAll('.iv-opt')[1]?.click());
await new Promise(r=>setTimeout(r,200));
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Check'));b.click()});
await new Promise(r=>setTimeout(r,600));
const info=await pg.evaluate(()=>{
  const right=document.querySelector('.expl-right');
  const out={html: right?right.innerHTML.slice(0,700):'none',
    labels:[...document.querySelectorAll('.expl b, .expl-right b')].map(b=>b.textContent)};
  return out;
});
console.log(JSON.stringify(info,null,1));
await b.close(); srv.close();
