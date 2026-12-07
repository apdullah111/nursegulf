import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){ r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u])); }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4374);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots38/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const look=()=>pg.evaluate(()=>({
  h1:document.querySelector('h1')?.innerText,
  sub:document.querySelector('p.sub')?.innerText,
  tabs:[...document.querySelectorAll('.sec-tabs button')].map(b=>b.innerText.replace(/\n/g,' ')),
  cards:document.querySelectorAll('.sch-card').length,
  langs:[...document.querySelectorAll('.jobs-filters select')][1]?[...[...document.querySelectorAll('.jobs-filters select')][1].options].map(o=>o.value):null,
  modes:[...document.querySelectorAll('.fund-row button')].map(b=>b.innerText.replace(/\n/g,' ')),
  docW:document.documentElement.scrollWidth}));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4374/#/events',{waitUntil:'networkidle0'}); await wait(1600);
console.log('EVENTS-1280',JSON.stringify(await look()));
await pg.screenshot({path:out+'events-1280.png'});
await pg.goto('http://localhost:4374/#/courses',{waitUntil:'networkidle0'}); await wait(1600);
console.log('COURSES-1280',JSON.stringify(await look()));
await pg.screenshot({path:out+'courses-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4374/?m=1#/events',{waitUntil:'networkidle0'}); await wait(1600);
console.log('EVENTS-390',JSON.stringify(await look()));
await pg.screenshot({path:out+'events-390.png'});
await b.close(); srv.close();
