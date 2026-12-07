import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4280);
const data=JSON.parse(fs.readFileSync('public/scholarships/index.json','utf8')).entries;
const exp={all:data.length,full:data.filter(e=>e.funding==='full').length,partial:data.filter(e=>e.funding==='partial').length,none:data.filter(e=>e.funding==='none').length};
const expNone=data.filter(e=>/^not stated on the page\.?$/i.test((e.deadline||'').trim())).length;
const expDates=data.filter(e=>/^\d{4}-\d{2}-\d{2}/.test((e.deadline||'').trim())).length;
console.log('file:',JSON.stringify(exp),'not-stated',expNone,'dated',expDates);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots20/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4280/#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
const top=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  pills:[...document.querySelectorAll('.fund-pill')].map(e=>e.innerText.replace(/\n/g,' ')),
  groups:[...document.querySelectorAll('.sch-h')].map(e=>e.innerText.replace(/\n/g,' ')),
  cards:document.querySelectorAll('.sch-card').length,
  badges:[...new Set([...document.querySelectorAll('.fund-badge')].map(e=>e.className+'|'+e.innerText))],
  noneDeads:document.querySelectorAll('.sch-dead.none').length,
  firstCard:document.querySelector('.sch-card')?.innerText.replace(/\n/g,' | '),
}));
console.log('top:',JSON.stringify(top));
await pg.screenshot({path:out+'sch-1280.png'});
await pg.evaluate(()=>[...document.querySelectorAll('.fund-pill')].find(e=>/Fully funded/.test(e.innerText))?.click()); await wait(400);
console.log('full filter cards:',await pg.evaluate(()=>document.querySelectorAll('.sch-card').length),'count line:',await pg.evaluate(()=>document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')));
await pg.screenshot({path:out+'sch-full-1280.png'});
await pg.evaluate(()=>[...document.querySelectorAll('.fund-pill')][0].click()); await wait(300);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(e=>/Fully funded/.test(e.innerText)); c?.click();}); await wait(500);
const det=await pg.evaluate(()=>({h1:document.querySelector('.sch-detail h1')?.innerText, facts:[...document.querySelectorAll('.sch-fact')].map(f=>f.innerText.replace(/\n/g,' | ').slice(0,140)), link:document.querySelector('.sch-actions a')?.getAttribute('href'), checked:document.querySelector('.sch-checked')?.innerText}));
console.log('detail:',JSON.stringify(det).slice(0,800));
await pg.screenshot({path:out+'sch-detail-1280.png'});
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(400);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(e=>/Deadline not stated on the page/.test(e.innerText)); c?.click();}); await wait(500);
console.log('none detail deadline:',await pg.evaluate(()=>[...document.querySelectorAll('.sch-fact')].map(f=>f.innerText.replace(/\n/g,' | ')).find(t=>/DEADLINE/i.test(t))));
await pg.screenshot({path:out+'sch-detail-none-1280.png'});
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(400);
await pg.evaluate(()=>[...document.querySelectorAll('.sch-group button')].find(b=>b.innerText==='Country')?.click()); await wait(500);
console.log('country groups:',await pg.evaluate(()=>[...document.querySelectorAll('.sch-h')].map(e=>e.innerText.replace(/\n/g,' ')).slice(0,8)));
await pg.screenshot({path:out+'sch-country-1280.png'});
for (const w of [1280,1024,820]){
  await pg.setViewport({width:w,height:800}); await pg.goto('http://localhost:4280/?r='+Date.now()+'#/scholarships',{waitUntil:'networkidle0'}); await wait(500);
  const fit=await pg.evaluate(()=>({w:innerWidth,docW:document.documentElement.scrollWidth,navRight:Math.round(document.querySelector('.nav-d')?.getBoundingClientRect().right||0),switchLeft:Math.round(document.querySelector('.track-switch')?.getBoundingClientRect().left||0),switchRight:Math.round(document.querySelector('.track-switch')?.getBoundingClientRect().right||0)}));
  console.log('fit',JSON.stringify(fit));
  await pg.screenshot({path:out+`nav-${w}.png`,clip:{x:0,y:0,width:w,height:80}});
}
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4280/?r='+Date.now()+'#/scholarships',{waitUntil:'networkidle0'}); await wait(800);
await pg.screenshot({path:out+'sch-390.png'});
console.log('390 docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(e=>/Fully funded/.test(e.innerText)); c?.click();}); await wait(500);
await pg.screenshot({path:out+'sch-detail-390.png'});
const pg2=await b.newPage();
await pg2.setRequestInterception(true);
pg2.on('request',req=>{ if(req.url().includes('/scholarships/index.json')) return req.respond({status:404,body:'not found'}); req.continue(); });
await pg2.setViewport({width:1280,height:800});
await pg2.goto('http://localhost:4280/#/scholarships',{waitUntil:'networkidle0'}); await wait(700);
console.log('missing:',await pg2.evaluate(()=>document.querySelector('.jobs-fail')?.innerText.replace(/\n/g,' | ')));
await pg2.screenshot({path:out+'sch-missing-1280.png'});
await b.close(); srv.close();
