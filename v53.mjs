import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4330);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots26/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4330/#/jobs',{waitUntil:'networkidle0'}); await wait(1300);
console.log('LIST',JSON.stringify(await pg.evaluate(()=>({
  notes:document.querySelectorAll('main .note').length,
  noteTexts:[...document.querySelectorAll('main .note')].map(n=>n.innerText.slice(0,60)),
  group:document.querySelector('.jobs-group-toggle')?.innerText.replace(/\n/g,' '),
}))));
await pg.screenshot({path:out+'jobs-list-1280.png'});
await pg.evaluate(()=>{const t=document.querySelector('.jobs-group-toggle'); t&&t.click();}); await wait(600);
await pg.evaluate(()=>{const cards=[...document.querySelectorAll('.jobs-country')]; const z=cards.find(c=>/^0$/.test(c.querySelector('.jobs-country-count')?.innerText||'')); (z||cards[0]).click();}); await wait(900);
console.log('ZERO',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,sub:document.querySelector('.jobs-detail-head .sub')?.innerText,notes:document.querySelectorAll('main .note').length,body:document.querySelector('.jobs-detail')?.innerText.replace(/\n/g,' | ').slice(0,150)}))));
await pg.screenshot({path:out+'jobs-zero-country-1280.png'});
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(700);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.jobs-country')].find(x=>!/^0$/.test(x.querySelector('.jobs-country-count')?.innerText||'')); c&&c.click();}); await wait(900);
console.log('FULL',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,sub:document.querySelector('.jobs-detail-head .sub')?.innerText,notes:document.querySelectorAll('main .note').length}))));
await pg.screenshot({path:out+'jobs-country-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4330/?r=1#/jobs',{waitUntil:'networkidle0'}); await wait(1300);
console.log('390 notes',await pg.evaluate(()=>document.querySelectorAll('main .note').length),'docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.screenshot({path:out+'jobs-390.png'});
await b.close(); srv.close();
