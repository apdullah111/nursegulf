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
}).listen(4379);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots41/';
fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage();
const errs=[]; pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); pg.on('pageerror',e=>errs.push('pageerror: '+e.message));
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4379/#/courses',{waitUntil:'networkidle0'}); await wait(1600);
const state=()=>pg.evaluate(()=>({
  selects:[...document.querySelectorAll('.jobs-filters select')].map(s=>({label:s.getAttribute('aria-label'),options:[...s.options].map(o=>o.value)})),
  levels:[...document.querySelectorAll('.jobs-filters .jobs-toggle, .jobs-filters .chip, .jobs-pills button')].map(b=>b.innerText.replace(/\s+/g,' ').trim()),
  meta:[...document.querySelectorAll('.jobs-meta span')].map(s=>s.innerText),
  shown:document.querySelectorAll('.sch-card').length,
  docW:document.documentElement.scrollWidth,
}));
console.log('ALL', JSON.stringify(await state(),null,1));
await pg.screenshot({path:out+'courses-filters-390.png'});
async function pick(label,value){
  const ok=await pg.evaluate((l,v)=>{const s=[...document.querySelectorAll('.jobs-filters select')].find(x=>x.getAttribute('aria-label')===l); if(!s)return false;
    const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,v); s.dispatchEvent(new Event('change',{bubbles:true})); return true;},label,value);
  await wait(700); return ok;
}
for (const v of ['Egypt','Qatar','Online','all']) {
  await pick('Filter by country or online', v); await wait(500);
  console.log('place='+v, JSON.stringify(await pg.evaluate(()=>({shown:document.querySelectorAll('.sch-card').length, meta:[...document.querySelectorAll('.jobs-meta span')].map(s=>s.innerText)}))));
}
await pg.goto('http://localhost:4379/#/events',{waitUntil:'networkidle0'}); await wait(1400);
console.log('EVENTS', JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.jobs-filters select')].map(s=>({label:s.getAttribute('aria-label'),options:[...s.options].map(o=>o.value)})))));
const d=await b.newPage();
await d.setViewport({width:1280,height:900});
await d.goto('http://localhost:4379/#/courses',{waitUntil:'networkidle0'}); await wait(1500);
console.log('1280', JSON.stringify(await d.evaluate(()=>({opts:[...document.querySelectorAll('.jobs-filters select')].map(s=>({label:s.getAttribute('aria-label'),n:s.options.length,options:[...s.options].map(o=>o.value)})), docW:document.documentElement.scrollWidth}))));
await d.screenshot({path:out+'courses-filters-1280.png'});
console.log('console errors:', errs.length, JSON.stringify(errs.slice(0,5)));
await b.close(); srv.close();
