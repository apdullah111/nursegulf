import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4451);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); const errs=[];
pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text());});
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4451/#/',{waitUntil:'load'}); await wait(2500);
console.log('HIT', JSON.stringify(await pg.evaluate(()=>{
  const btns=[...document.querySelectorAll('.track-switch button')];
  return btns.map(b=>{const r=b.getBoundingClientRect(); const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return {t:b.textContent.trim(),rect:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],hit:el?el.tagName+'.'+el.className+':'+(el.textContent||'').trim().slice(0,20):null, disabled:b.disabled, pe:getComputedStyle(b).pointerEvents, vis:getComputedStyle(b).visibility, op:getComputedStyle(b).opacity};});
})));
// nav click test
await pg.click('.nav-d button:nth-child(3)'); await wait(900);
console.log('ROUTE after nav click', await pg.evaluate(()=>location.hash));
// direct DOM click test on track button
const r=await pg.evaluate(()=>{const b=[...document.querySelectorAll('.track-switch button')][1]; b.click(); return b.className;});
await wait(900);
console.log('DOMCLICK', r, 'eyebrow', await pg.evaluate(()=>document.querySelector('.eyebrow')?.textContent||'(none)'), 'store', await pg.evaluate(()=>localStorage.getItem('ng.store.v2')));
console.log('ERR',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
