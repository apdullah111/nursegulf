import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const MODE=process.env.MODE||'full';
const FILES={
  '/courses/index.json':'/tmp/fixture-courses.json',
  '/events/index.json':'/tmp/fixture-events.json',
  '/diplomas/index.json':'/tmp/fixture-diplomas.json',
};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(u in FILES){
    if(MODE==='nodiplomas' && u==='/diplomas/index.json'){ r.statusCode=404; return r.end(''); }
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u]));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4367);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots34/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const look=()=>pg.evaluate(()=>({
  h1:document.querySelector('h1')?.innerText,
  tabs:[...document.querySelectorAll('.sec-tabs button')].map(b=>b.innerText.replace(/\n/g,' ')),
  nav:[...document.querySelectorAll('.nav-d button')].map(b=>b.innerText).join(','),
  navOn:[...document.querySelectorAll('.nav-d button.on')].map(b=>b.innerText),
  cards:document.querySelectorAll('.sch-card').length,
  empty:document.querySelector('.jobs-empty h3')?.innerText||null,
  docW:document.documentElement.scrollWidth}));

await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4367/#/courses',{waitUntil:'networkidle0'}); await wait(1500);
console.log('COURSES',JSON.stringify(await look()));
// Arabic search
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'المجلس'); i.dispatchEvent(new Event('input',{bubbles:true}));});
await wait(700);
console.log('AR-SEARCH',JSON.stringify(await pg.evaluate(()=>({cards:[...document.querySelectorAll('.sch-card h3')].map(h=>h.innerText),count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')}))));
await pg.screenshot({path:out+'arabic-search-1280.png'});
// language options
await pg.goto('http://localhost:4367/?x=1#/courses',{waitUntil:'networkidle0'}); await wait(1400);
console.log('LANG-OPTS',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.jobs-filters select')].map(s=>[...s.options].map(o=>o.value)))));
console.log('LEVEL-PILLS',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.fund-row button')].map(b=>b.innerText.replace(/\n/g,' ')))));
// diplomas
await pg.goto('http://localhost:4367/#/diplomas',{waitUntil:'networkidle0'}); await wait(1400);
console.log('DIPLOMAS',JSON.stringify(await look()));
await pg.screenshot({path:out+'diplomas-1280.png'});
await pg.evaluate(()=>document.querySelector('.sch-card').click()); await wait(800);
console.log('DIP-DETAIL',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,facts:[...document.querySelectorAll('.sch-fact')].map(f=>f.innerText.replace(/\n/g,' ')),link:document.querySelector('.sch-actions a')?.innerText.replace(/\n/g,' ')}))));
await pg.screenshot({path:out+'diploma-detail-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4367/?m=1#/diplomas',{waitUntil:'networkidle0'}); await wait(1400);
console.log('390-DIP',JSON.stringify(await look()));
await pg.screenshot({path:out+'diplomas-390.png'});
await b.close(); srv.close();
