import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4300);
const data=JSON.parse(fs.readFileSync('public/scholarships/index.json','utf8')).entries;
console.log('file levels: phd',data.filter(e=>/phd|doctor/i.test(e.level||'')).length,'of',data.length);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots22/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4300/#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
const top=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  rows:[...document.querySelectorAll('.fund-row')].map(r=>[...r.querySelectorAll('button')].map(b=>b.innerText.replace(/\n/g,' '))),
  count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  groups:[...document.querySelectorAll('.sch-h')].map(e=>e.innerText.replace(/\n/g,' ')),
  firstCard:document.querySelector('.sch-card')?.innerText.replace(/\n/g,' | '),
}));
console.log('top:',JSON.stringify(top));
await pg.screenshot({path:out+'filters-1280.png'});
await pg.evaluate(()=>[...document.querySelectorAll('.fund-row')][0].querySelectorAll('button')[2].click()); await wait(500);
const phd=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  cards:document.querySelectorAll('.sch-card').length,
  card:document.querySelector('.sch-card')?.innerText.replace(/\n/g,' | '),
  fundingRow:[...document.querySelectorAll('.fund-row')][1].innerText.replace(/\n/g,' '),
}));
console.log('phd:',JSON.stringify(phd));
await pg.screenshot({path:out+'phd-1280.png'});
await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(600);
const det=await pg.evaluate(()=>({
  h1:document.querySelector('.sch-detail h1')?.innerText,
  order:[...document.querySelectorAll('.sch-fact h4')].map(h=>h.innerText),
  dashes:[...document.querySelectorAll('.sch-dash')].length,
  apply:document.querySelector('.sch-actions a.btn.p')?.getAttribute('href'),
  secondary:document.querySelector('.sch-actions a.btn.s')?.getAttribute('href'),
  checked:document.querySelector('.sch-checked')?.innerText,
}));
console.log('detail:',JSON.stringify(det).slice(0,900));
await pg.screenshot({path:out+'phd-detail-1280.png',fullPage:true});
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(400);
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4300/?r='+Date.now()+'#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
await pg.screenshot({path:out+'list-390.png'});
console.log('390 docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.evaluate(()=>[...document.querySelectorAll('.fund-row')][0].querySelectorAll('button')[2].click()); await wait(500);
await pg.screenshot({path:out+'phd-390.png'});
await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(600);
await pg.screenshot({path:out+'phd-detail-390.png',fullPage:true});
await b.close(); srv.close();
