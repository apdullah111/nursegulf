import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const SCH='/tmp/live-sch.json';
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(u==='/scholarships/index.json'){ r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(SCH)); }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4363);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots32/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const state=()=>pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  levelPills:[...document.querySelectorAll('.fund-row')][0]?.innerText.replace(/\n/g,' '),
  fundPills:[...document.querySelectorAll('.fund-row')][1]?.innerText.replace(/\n/g,' '),
  heads:[...document.querySelectorAll('.sch-h')].map(h=>h.innerText.replace(/\n/g,' ')),
  cards:document.querySelectorAll('.sch-card').length,
  badges:{open:document.querySelectorAll('.elig-badge.yes').length,cond:document.querySelectorAll('.elig-badge.conditional').length,no:document.querySelectorAll('.elig-badge.no').length},
  closedHeads:[...document.querySelectorAll('.sch-h')].filter(h=>/Not open to you/.test(h.innerText)).length,
  notes:document.querySelectorAll('.sch-blocked-note').length,
  docW:document.documentElement.scrollWidth}));
const click=async(sel,txt)=>{await pg.evaluate((sel,txt)=>{const el=[...document.querySelectorAll(sel)].find(x=>x.innerText.trim().startsWith(txt)); el?.click();},sel,txt); await wait(600);};

await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4363/#/scholarships',{waitUntil:'networkidle0'}); await wait(1300);
console.log('DEFAULT',JSON.stringify(await state()));
await pg.screenshot({path:out+'default-1280.png'});
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.fund-row[aria-label=\"Level\"] button')].find(x=>x.innerText.startsWith("Master's")); b.click();}); await wait(700);
console.log('MASTERS',JSON.stringify(await state()));
await pg.screenshot({path:out+'masters-1280.png'});
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.fund-row[aria-label=\"Level\"] button')].find(x=>x.innerText.startsWith('PhD')); b.click();}); await wait(700);
console.log('PHD',JSON.stringify(await state()));
await pg.screenshot({path:out+'phd-1280.png'});
// search reaches a closed entry
await pg.goto('http://localhost:4363/?s=1#/scholarships',{waitUntil:'networkidle0'}); await wait(1200);
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'Commonwealth'); i.dispatchEvent(new Event('input',{bubbles:true}));});
await wait(900);
console.log('SEARCH',JSON.stringify(await pg.evaluate(()=>({
  cards:document.querySelectorAll('.sch-card').length,
  titles:[...document.querySelectorAll('.sch-card h3')].map(h=>h.innerText),
  badges:[...document.querySelectorAll('.sch-card .elig-badge')].map(b=>b.innerText.replace(/\n/g,' ')),
  dates:[...document.querySelectorAll('.sch-card .sch-dead')].map(d=>d.innerText.replace(/\n/g,' ')),
  heads:[...document.querySelectorAll('.sch-h')].map(h=>h.innerText.replace(/\n/g,' '))}))));
await pg.screenshot({path:out+'search-closed-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4363/?m=1#/scholarships',{waitUntil:'networkidle0'}); await wait(1300);
console.log('390',JSON.stringify(await state()));
await pg.screenshot({path:out+'default-390.png'});
await b.close(); srv.close();
