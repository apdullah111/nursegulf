import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const MODE=process.env.MODE||'fixture';
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(u==='/courses/index.json'||u==='/events/index.json'){
    if(MODE==='empty'){ r.statusCode=404; return r.end(''); }
    const f=u.startsWith('/courses')?'/tmp/fixture-courses.json':'/tmp/fixture-events.json';
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(f));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4364);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots33/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const nav=()=>pg.evaluate(()=>({
  desktop:[...document.querySelectorAll('.nav-d button')].map(b=>b.innerText),
  more:null, cards:document.querySelectorAll('.sch-card').length,
  h1:document.querySelector('h1')?.innerText, tabs:[...document.querySelectorAll('.sec-tabs button')].map(b=>b.innerText.replace(/\n/g,' ')),
  empty:document.querySelector('.jobs-empty h3')?.innerText||null,
  body:document.body.innerText.slice(0,240).replace(/\n/g,' | '),
  docW:document.documentElement.scrollWidth}));

await pg.setViewport({width:1280,height:1000});
if(MODE==='empty'){
  await pg.goto('http://localhost:4364/#/home',{waitUntil:'networkidle0'}); await wait(1500);
  console.log('EMPTY-NAV',JSON.stringify(await pg.evaluate(()=>({desktop:[...document.querySelectorAll('.nav-d button')].map(b=>b.innerText),hasCourses:!!document.querySelector('.nav-d button.on')}))));
  await pg.evaluate(()=>document.querySelector('.more-btn').click()); await wait(400);
  console.log('EMPTY-MORE',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.more-item b')].map(b=>b.innerText))));
  await pg.evaluate(()=>document.querySelector('.more-scrim').click()); await wait(300);
  await pg.goto('http://localhost:4364/#/courses',{waitUntil:'networkidle0'}); await wait(1400);
  console.log('EMPTY-ROUTE',JSON.stringify(await nav()));
  await pg.screenshot({path:out+'empty-1280.png'});
} else {
  await pg.goto('http://localhost:4364/#/home',{waitUntil:'networkidle0'}); await wait(1500);
  console.log('NAV',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.nav-d button')].map(b=>b.innerText))));
  await pg.goto('http://localhost:4364/#/courses',{waitUntil:'networkidle0'}); await wait(1400);
  console.log('COURSES',JSON.stringify(await nav()));
  await pg.screenshot({path:out+'courses-1280.png'});
  // level filter
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.fund-row button')].find(x=>x.innerText.startsWith('Nurses')); b.click();}); await wait(600);
  console.log('LEVEL',JSON.stringify(await pg.evaluate(()=>({cards:document.querySelectorAll('.sch-card').length,count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')}))));
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.jobs-clear-all')][0]; b?.click();}); await wait(500);
  // country select
  console.log('PLACE-OPTS',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.jobs-filters select')].map(s=>[...s.options].map(o=>o.value)))));
  await pg.evaluate(()=>{const s=document.querySelector('.jobs-filters select'); const set=Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value').set; set.call(s,'Online'); s.dispatchEvent(new Event('change',{bubbles:true}));}); await wait(600);
  console.log('PLACE',JSON.stringify(await pg.evaluate(()=>({cards:document.querySelectorAll('.sch-card').length,count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')}))));
  await pg.evaluate(()=>{document.querySelector('.jobs-clear-all')?.click();}); await wait(500);
  // detail
  await pg.evaluate(()=>document.querySelector('.sch-card').click()); await wait(800);
  console.log('DETAIL',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,facts:[...document.querySelectorAll('.sch-fact h4')].map(h=>h.innerText),link:document.querySelector('.sch-actions a')?.innerText.replace(/\n/g,' ')}))));
  await pg.screenshot({path:out+'course-detail-1280.png'});
  // events tab
  await pg.goto('http://localhost:4364/#/events',{waitUntil:'networkidle0'}); await wait(1400);
  console.log('EVENTS',JSON.stringify(await nav()));
  await pg.screenshot({path:out+'events-1280.png'});
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.fund-row button')].find(x=>x.innerText.startsWith('In person')); b.click();}); await wait(600);
  console.log('INPERSON',JSON.stringify(await pg.evaluate(()=>({cards:document.querySelectorAll('.sch-card').length,count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')}))));
  await pg.evaluate(()=>document.querySelector('.sch-card').click()); await wait(800);
  console.log('EVENT-DETAIL',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,facts:[...document.querySelectorAll('.sch-fact')].map(f=>f.innerText.replace(/\n/g,' ')).slice(0,4)}))));
  await pg.screenshot({path:out+'event-detail-1280.png'});
  await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await pg.goto('http://localhost:4364/?a=1#/courses',{waitUntil:'networkidle0'}); await wait(1400);
  console.log('390-COURSES',JSON.stringify(await nav()));
  await pg.screenshot({path:out+'courses-390.png'});
  await pg.goto('http://localhost:4364/?b=1#/events',{waitUntil:'networkidle0'}); await wait(1400);
  console.log('390-EVENTS',JSON.stringify(await nav()));
  await pg.screenshot({path:out+'events-390.png'});
}
await b.close(); srv.close();
