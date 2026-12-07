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
}).listen(4376);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots38/';
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4376/#/events',{waitUntil:'networkidle0'}); await wait(1600);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/ICN Congress/.test(x.innerText)); c.scrollIntoView({block:'center'});}); await wait(500);
console.log(JSON.stringify(await pg.evaluate(()=>({docW:document.documentElement.scrollWidth, fee:[...document.querySelectorAll('.sch-card')].find(x=>/ICN Congress/.test(x.innerText))?.innerText.replace(/\n/g,' | ')}))));
await pg.screenshot({path:out+'icn-fee-390.png'});
await b.close(); srv.close();
