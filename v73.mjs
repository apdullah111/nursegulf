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
}).listen(4377);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots39/';
fs.mkdirSync(out,{recursive:true});
const chips=pg=>pg.evaluate(()=>[...document.querySelectorAll('.sch-card')].map(c=>({
  title:c.querySelector('h3')?.innerText, chip:c.querySelector('.tag.fee')?.innerText||null,
  where:c.querySelector('.sch-where')?.innerText, whereH:Math.round(c.querySelector('.sch-where')?.getBoundingClientRect().height||0),
  cardW:Math.round(c.getBoundingClientRect().width)})));

const m=await b.newPage();
await m.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await m.goto('http://localhost:4377/#/events',{waitUntil:'networkidle0'}); await wait(1600);
console.log('390 docW', await m.evaluate(()=>document.documentElement.scrollWidth));
console.log(JSON.stringify(await chips(m),null,1));
await m.screenshot({path:out+'events-390-top.png'});
for (const [name,needle] of [['icn','ICN Congress'],['excon','Africa Health ExCon']]) {
  await m.evaluate(n=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>x.innerText.includes(n)); c.scrollIntoView({block:'center'});},needle); await wait(500);
  await m.screenshot({path:out+name+'-390.png'});
}
// detail view at 390
await m.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>x.innerText.includes('ICN Congress')); c.scrollIntoView({block:'center'}); c.click();});
await wait(900);
console.log('detail fee:', JSON.stringify(await m.evaluate(()=>[...document.querySelectorAll('.sch-fact')].map(f=>f.querySelector('h4').innerText+' = '+f.querySelector('p').innerText))));
console.log('detail docW', await m.evaluate(()=>document.documentElement.scrollWidth));
await m.screenshot({path:out+'detail-390.png',fullPage:true});

const d=await b.newPage();
await d.setViewport({width:1280,height:900,deviceScaleFactor:1});
await d.goto('http://localhost:4377/#/events',{waitUntil:'networkidle0'}); await wait(1600);
console.log('1280 docW', await d.evaluate(()=>document.documentElement.scrollWidth));
await d.screenshot({path:out+'events-1280.png'});
await d.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>x.innerText.includes('ICN Congress')); c.click();});
await wait(900);
await d.screenshot({path:out+'detail-1280.png'});
await b.close(); srv.close();
