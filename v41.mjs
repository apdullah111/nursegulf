import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4290);
const data=JSON.parse(fs.readFileSync('public/scholarships/index.json','utf8')).entries;
const cnt=(f)=>data.filter(e=>e.funding===f).length;
const usable=(f)=>data.filter(e=>e.funding===f&&e.eligible_egypt!=='no').length;
console.log('file: all',data.length,'full',cnt('full'),'usable-full',usable('full'),'yes',data.filter(e=>e.eligible_egypt==='yes').length,'cond',data.filter(e=>e.eligible_egypt==='conditional').length,'no',data.filter(e=>e.eligible_egypt==='no').length);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots21/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4290/#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
const top=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  pills:[...document.querySelectorAll('.fund-pill')].map(e=>e.innerText.replace(/\n/g,' ')),
  countLine:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  groups:[...document.querySelectorAll('.sch-h')].map(e=>e.innerText.replace(/\n/g,' ')),
  cards:document.querySelectorAll('.sch-card').length,
  eligBadges:[...new Set([...document.querySelectorAll('.elig-badge')].map(e=>e.className+'|'+e.innerText))],
  blockedNotes:[...document.querySelectorAll('.sch-blocked-note')].map(e=>e.innerText.slice(0,80)),
}));
console.log('top:',JSON.stringify(top));
await pg.screenshot({path:out+'elig-1280.png'});
await pg.evaluate(()=>document.querySelector('.sch-h.blocked')?.scrollIntoView({block:'center'})); await wait(400);
await pg.screenshot({path:out+'elig-blocked-1280.png'});
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(e=>/Commonwealth/.test(e.innerText)); c?.click();}); await wait(600);
const det=await pg.evaluate(()=>({h1:document.querySelector('.sch-detail h1')?.innerText, elig:[...document.querySelectorAll('.elig-badge')].map(e=>e.innerText), check:document.querySelector('.sch-elig-check')?.innerText.replace(/\n/g,' | ')}));
console.log('blocked detail:',JSON.stringify(det));
await pg.screenshot({path:out+'elig-detail-blocked-1280.png'});
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(400);
await pg.evaluate(()=>[...document.querySelectorAll('.fund-pill')].find(e=>/Fully funded/.test(e.innerText))?.click()); await wait(400);
console.log('full filter:',await pg.evaluate(()=>document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')),'cards',await pg.evaluate(()=>document.querySelectorAll('.sch-card').length),'blocked',await pg.evaluate(()=>document.querySelectorAll('.sch-h.blocked').length));
await pg.screenshot({path:out+'elig-full-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4290/?r='+Date.now()+'#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
await pg.screenshot({path:out+'elig-390.png'});
console.log('390 docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(e=>/Chevening/.test(e.innerText)); c?.click();}); await wait(500);
await pg.screenshot({path:out+'elig-detail-390.png'});
await b.close(); srv.close();
