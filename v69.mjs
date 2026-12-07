import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
// the real live data, downloaded to /tmp
const FILES={
  '/courses/index.json':'/tmp/live-courses.json',
  '/events/index.json':'/tmp/live-events.json',
};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u]));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4373);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots37/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
const scan=()=>pg.evaluate(()=>{
  const cards=[...document.querySelectorAll('.sch-card')];
  const txt=cards.map(c=>c.innerText);
  return {
    cards:cards.length,
    issuedBy:txt.filter(t=>/Issued by/i.test(t)).length,
    sentences:txt.filter(t=>/VCPH|states:|no named external accreditor|100% open-access/i.test(t)).length,
    paho:txt.find(t=>/Pan American/.test(t))||null,
    m3aarf:txt.find(t=>/معارف/.test(t))||null,
    docW:document.documentElement.scrollWidth};
});
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4373/#/courses',{waitUntil:'networkidle0'}); await wait(1600);
console.log('1280',JSON.stringify(await scan()));
// shoot a PAHO card
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/Pan American/.test(x.innerText)); c.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:out+'paho-1280.png'});
// shoot a m3aarf card
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/معارف/.test(x.innerText)); c.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:out+'m3aarf-1280.png'});
// details: issuer block must be a name only
for (const [needle,tag] of [[/Pan American/,'paho'],[/معارف/,'m3aarf']]) {
  await pg.goto('http://localhost:4373/?r='+tag+'#/courses',{waitUntil:'networkidle0'}); await wait(1400);
  await pg.evaluate((n)=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>new RegExp(n).test(x.innerText)); c.click();},needle.source); await wait(800);
  console.log('DETAIL-'+tag,JSON.stringify(await pg.evaluate(()=>{
    const f=[...document.querySelectorAll('.sch-fact')].find(x=>/CERTIFICATE ISSUED BY/i.test(x.querySelector('h4')?.innerText||''));
    return {value:f?.querySelector('p')?.innerText||null, whole:document.body.innerText.includes('VCPH states')||document.body.innerText.includes('no named external accreditor')};
  })));
  await pg.screenshot({path:out+tag+'-detail-1280.png'});
}
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4373/?m=1#/courses',{waitUntil:'networkidle0'}); await wait(1600);
console.log('390',JSON.stringify(await scan()));
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/Pan American/.test(x.innerText)); c.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:out+'paho-390.png'});
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/معارف/.test(x.innerText)); c.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:out+'m3aarf-390.png'});
await b.close(); srv.close();
