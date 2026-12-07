import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4450);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); const errs=[];
pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text());});
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4450/#/',{waitUntil:'load'}); await wait(2500);
console.log('TRACKSWITCH', JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.track-switch button')].map(x=>({t:x.textContent.trim(),on:x.className})))));
console.log('EYEBROW0', await pg.evaluate(()=>document.querySelector('.eyebrow')?.textContent));
// try real mouse click
try { await pg.click('.track-switch button:nth-child(2)'); } catch(e) { console.log('mouseclick fail', e.message); }
await wait(1200);
console.log('AFTER_MOUSE eyebrow', await pg.evaluate(()=>document.querySelector('.eyebrow')?.textContent), 'store', await pg.evaluate(()=>localStorage.getItem('ng.store.v2')));
await pg.goto('http://localhost:4450/#/mock',{waitUntil:'load'}); await wait(1500);
console.log('MOCK cards', JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.topic')].map(c=>c.querySelector('h3')?.textContent+' | '+c.querySelector('.tag')?.textContent))));
console.log('ERR',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
