import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4361);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots30/'; fs.mkdirSync(out,{recursive:true});
const feed=JSON.parse(fs.readFileSync('dist/scholarships/index.json','utf8'));
const notes=feed.entries.map(e=>e.eligible_note).filter(Boolean);
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const scan=async()=>pg.evaluate((notes)=>{
  const txt=document.body.innerText;
  const hit=notes.filter(n=>txt.includes(n.slice(0,40)));
  return {noteEls:document.querySelectorAll('.sch-blocked-note').length, hit, cards:document.querySelectorAll('.sch-card').length, badges:document.querySelectorAll('.elig-badge').length, deads:document.querySelectorAll('.sch-dead').length, meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | ')};
},notes);
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4361/#/scholarships',{waitUntil:'networkidle0'}); await wait(1200);
console.log('LIST',JSON.stringify(await scan()));
await pg.screenshot({path:out+'list-1280.png'});
// scroll to the blocked section (Not open to you) and shoot it
await pg.evaluate(()=>{const h=[...document.querySelectorAll('.sch-h')].find(x=>/Not open to you/.test(x.innerText)); h?.scrollIntoView({block:'start'}); window.scrollBy(0,-70);}); await wait(500);
console.log('BLOCKED',JSON.stringify(await scan()));
await pg.screenshot({path:out+'blocked-1280.png'});
// detail page for a not-open entry
await pg.evaluate(()=>{const s=[...document.querySelectorAll('.sch-group-sec')].find(x=>/Not open to you/.test(x.querySelector('.sch-h')?.innerText||'')); s?.querySelector('.sch-card')?.click();}); await wait(900);
console.log('DETAIL',JSON.stringify(await scan()));
await pg.screenshot({path:out+'detail-no-1280.png'});
// detail page for a conditional entry
await pg.goto('http://localhost:4361/?x=1#/scholarships',{waitUntil:'networkidle0'}); await wait(1000);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/Chevening/.test(x.innerText)); c?.click();}); await wait(900);
console.log('DETAIL-COND',JSON.stringify(await scan()));
await pg.screenshot({path:out+'detail-cond-1280.png'});
// country grouping, then 390
await pg.goto('http://localhost:4361/?y=1#/scholarships',{waitUntil:'networkidle0'}); await wait(1000);
await pg.evaluate(()=>{[...document.querySelectorAll('.sch-group button')].find(b=>b.innerText==='Country')?.click();}); await wait(700);
console.log('COUNTRY',JSON.stringify(await scan()));
await pg.screenshot({path:out+'country-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4361/?z=1#/scholarships',{waitUntil:'networkidle0'}); await wait(1200);
console.log('390',JSON.stringify(await scan()),'docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.screenshot({path:out+'list-390.png'});
await b.close(); srv.close();
