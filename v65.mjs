import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FILES={
  '/courses/index.json':'/tmp/fixture-courses.json',
  '/events/index.json':'/tmp/fixture-events.json',
  '/diplomas/index.json':'/tmp/fixture-diplomas.json',
};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u]));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4369);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots35/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const order=()=>pg.evaluate(()=>[...document.querySelectorAll('.sch-card')].map(c=>{
  const t=c.querySelector('h3')?.innerText;
  const issuer=c.querySelector('.sch-issuer')?.innerText||'';
  return t+' | '+issuer;
}));
await pg.setViewport({width:1280,height:1000});
for(const [route,name] of [['courses','COURSES'],['diplomas','DIPLOMAS'],['events','EVENTS']]){
  await pg.goto('http://localhost:4369/#/'+route,{waitUntil:'networkidle0'}); await wait(1500);
  console.log(name,JSON.stringify(await order()));
  console.log(name+'-TABS',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.sec-tabs button')].map(b=>b.innerText.replace(/\n/g,' ')))));
  await pg.screenshot({path:out+route+'-1280.png'});
}
// diploma detail (awarded by)
await pg.goto('http://localhost:4369/#/diplomas',{waitUntil:'networkidle0'}); await wait(1400);
await pg.evaluate(()=>document.querySelector('.sch-card').click()); await wait(800);
console.log('DIP-DETAIL',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,facts:[...document.querySelectorAll('.sch-fact')].map(f=>f.innerText.replace(/\n/g,' ')),link:document.querySelector('.sch-actions a')?.innerText.replace(/\n/g,' ')}))));
await pg.screenshot({path:out+'diploma-detail-1280.png'});
// arabic search still works
await pg.goto('http://localhost:4369/?a=1#/courses',{waitUntil:'networkidle0'}); await wait(1400);
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'المجلس'); i.dispatchEvent(new Event('input',{bubbles:true}));});
await wait(700);
console.log('AR',JSON.stringify(await pg.evaluate(()=>({cards:[...document.querySelectorAll('.sch-card h3')].map(h=>h.innerText),count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' ')}))));
await pg.screenshot({path:out+'arabic-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4369/?m=1#/diplomas',{waitUntil:'networkidle0'}); await wait(1400);
console.log('390',JSON.stringify(await pg.evaluate(()=>({docW:document.documentElement.scrollWidth,tabs:[...document.querySelectorAll('.sec-tabs button')].map(b=>b.innerText.replace(/\n/g,' ')),cards:document.querySelectorAll('.sch-card').length}))));
await pg.screenshot({path:out+'diplomas-390.png'});
await b.close(); srv.close();
