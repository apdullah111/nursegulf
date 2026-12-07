import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(u==='/courses/index.json'||u==='/events/index.json'){
    const f=u.startsWith('/courses')?'/tmp/fixture-courses.json':'/tmp/fixture-events.json';
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(f));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4366);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4366/#/courses',{waitUntil:'networkidle0'}); await wait(1400);
console.log(JSON.stringify(await pg.evaluate(()=>({
  cards:[...document.querySelectorAll('.sch-card')].map(c=>c.innerText.replace(/\n/g,' | ')),
  freeBadges:document.querySelectorAll('.elig-badge.yes').length,
  detailBadge:(()=>{return null})()}))));
await pg.screenshot({path:'/downloads/shots33/courses-1280.png'});
await pg.evaluate(()=>document.querySelector('.sch-card').click()); await wait(700);
console.log('DETAIL',JSON.stringify(await pg.evaluate(()=>({badges:[...document.querySelectorAll('.sch-badges .tag, .sch-badges .elig-badge')].map(x=>x.innerText)}))));
await b.close(); srv.close();
