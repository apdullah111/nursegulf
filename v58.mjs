import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FEED=process.env.FEED, TAG=process.env.TAG;
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(u==='/jobs/index.json'){ r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FEED)); }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4362);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots31/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const openUK=async()=>{
  await pg.goto('http://localhost:4362/?t='+Date.now()+'#/jobs',{waitUntil:'networkidle0'}); await wait(1400);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.jobs-country')].find(x=>/United Kingdom/.test(x.innerText)); b?.click();});
  await wait(1300);
};
const rows=()=>pg.evaluate(()=>[...document.querySelectorAll('.job')].map(a=>a.querySelector('h3')?.innerText+' | '+(a.querySelector('.tag.pay')?.innerText||'no pay')));
const controls=()=>pg.evaluate(()=>({
  sort:[...document.querySelectorAll('.jobs-sort button')].map(b=>b.innerText+(b.classList.contains('on')?'*':'')),
  count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  pays:document.querySelectorAll('.tag.pay').length, cards:document.querySelectorAll('.job').length,
  docW:document.documentElement.scrollWidth}));

await pg.setViewport({width:1280,height:1000});
await openUK(); await wait(400);
console.log(TAG,'1280',JSON.stringify(await controls()));
console.log(TAG,'TOP',JSON.stringify((await rows()).slice(0,6)));
await pg.screenshot({path:out+TAG+'-country-1280.png'});
await pg.evaluate(()=>{[...document.querySelectorAll('.jobs-sort button')].find(b=>b.innerText==='Highest pay')?.click();}); await wait(700);
console.log(TAG,'PAYSORT-TOP',JSON.stringify((await rows()).slice(0,4)));
await pg.screenshot({path:out+TAG+'-paysort-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await openUK(); await wait(500);
console.log(TAG,'390',JSON.stringify(await controls()));
await pg.screenshot({path:out+TAG+'-country-390.png'});
await b.close(); srv.close();
