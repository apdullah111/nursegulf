import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4260);
const sample=fs.readFileSync('/downloads/jobs-sample/index.json','utf8');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/shots18/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage();
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const serveSample=async()=>{ await pg.setRequestInterception(true); pg.on('request',req=>{ const u=req.url(); if(u.includes('/jobs/index.json')) return req.respond({status:200,contentType:'application/json',body:sample}); req.continue(); }); };

// 1. with the sample feed
await serveSample();
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4260/#/jobs',{waitUntil:'networkidle0'}); await wait(800);
const list=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  groups:[...document.querySelectorAll('.jobs-group-h')].map(e=>e.innerText.replace(/\n/g,' ')),
  countries:document.querySelectorAll('.jobs-country').length,
  firstRows:[...document.querySelectorAll('.jobs-country')].slice(0,4).map(e=>e.innerText.replace(/\n/g,' ')),
}));
console.log('list:',JSON.stringify(list));
await pg.screenshot({path:out+'jobs-1280.png'});
await pg.screenshot({path:out+'jobs-1280-full.png',fullPage:true});
// open Saudi Arabia
await pg.evaluate(()=>[...document.querySelectorAll('.jobs-country')].find(e=>/Saudi Arabia/.test(e.innerText))?.click()); await wait(600);
const det=await pg.evaluate(()=>({
  h1:document.querySelector('.jobs-detail-head h1')?.innerText.replace(/\n/g,' '),
  sub:document.querySelector('.jobs-detail .sub')?.innerText,
  count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  jobs:document.querySelectorAll('.job').length,
  first:document.querySelector('.job')?.innerText.replace(/\n/g,' | '),
  href:document.querySelector('.job')?.getAttribute('href'),
  target:document.querySelector('.job')?.getAttribute('target'),
}));
console.log('detail:',JSON.stringify(det));
await pg.screenshot({path:out+'jobs-country-1280.png'});
// keyword filter
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(i,'dialysis'); i.dispatchEvent(new Event('input',{bubbles:true}));}); await wait(500);
console.log('filtered:',await pg.evaluate(()=>document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')),'rows',await pg.evaluate(()=>document.querySelectorAll('.job').length));
await pg.screenshot({path:out+'jobs-filter-1280.png'});
// empty country
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(500);
await pg.evaluate(()=>[...document.querySelectorAll('.jobs-country')].find(e=>/^Jordan/.test(e.innerText))?.click()); await wait(500);
console.log('empty:',await pg.evaluate(()=>document.querySelector('.jobs-empty')?.innerText.replace(/\n/g,' | ')));
await pg.screenshot({path:out+'jobs-empty-1280.png'});

// 2. mobile
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4260/?r='+Date.now()+'#/jobs',{waitUntil:'networkidle0'}); await wait(800);
await pg.screenshot({path:out+'jobs-390.png'});
await pg.evaluate(()=>[...document.querySelectorAll('.jobs-country')].find(e=>/Saudi Arabia/.test(e.innerText))?.click()); await wait(600);
await pg.screenshot({path:out+'jobs-country-390.png'});
console.log('390 detail rows:',await pg.evaluate(()=>document.querySelectorAll('.job').length),'docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(400);
await pg.evaluate(()=>[...document.querySelectorAll('.jobs-country')].find(e=>/^Jordan/.test(e.innerText))?.click()); await wait(500);
await pg.screenshot({path:out+'jobs-empty-390.png'});

// 3. missing feed (no interception)
const pg2=await b.newPage();
pg2.on('pageerror',e=>console.log('PAGEERROR2:',e.message));
await pg2.setViewport({width:1280,height:900});
await pg2.goto('http://localhost:4260/#/jobs',{waitUntil:'networkidle0'}); await wait(800);
console.log('missing:',await pg2.evaluate(()=>document.querySelector('.jobs-fail')?.innerText.replace(/\n/g,' | ')));
await pg2.screenshot({path:out+'jobs-missing-1280.png'});
await pg2.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(800);
await pg2.screenshot({path:out+'jobs-missing-390.png'});
// home card
await pg.goto('http://localhost:4260/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(700);
await pg.evaluate(()=>document.querySelector('.jobs-home')?.scrollIntoView({block:'center'})); await wait(400);
await pg.screenshot({path:out+'jobs-home-390.png'});
await b.close(); srv.close();
