import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4445);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/heart12/'; fs.mkdirSync(out,{recursive:true});
// cold load: fresh incognito context = empty cache, no stored state
const ctx=await b.createBrowserContext();
const pg=await ctx.newPage();
pg.on('pageerror',e=>console.log('PAGEERROR',e.message));
await pg.setViewport({width:1280,height:900});
const t0=Date.now();
await pg.goto('http://localhost:4445/#/',{waitUntil:'domcontentloaded'});
for (const ms of [250,700,1500,2600,5000]) {
  const d=ms-(Date.now()-t0); if(d>0) await wait(d);
  await pg.screenshot({path:out+'cold-'+ms+'.png'});
  console.log('shot',ms, 'heartSVG', await pg.evaluate(()=>document.querySelectorAll('.heart-svg').length));
}
await pg.close(); await ctx.close();
// kidney state
const pg2=await b.newPage();
pg2.on('console',m=>{const t=m.text(); if(/anatomy|scene/.test(t)) console.log('CONSOLE',t);});
pg2.on('pageerror',e=>console.log('PAGEERROR2',e.message));
await pg2.setViewport({width:1280,height:900});
await pg2.goto('http://localhost:4445/#/courses',{waitUntil:'load'});
await wait(7000);
console.log('ANAT', JSON.stringify(await pg2.evaluate(()=>window.__ngAnatomy||null)));
await pg2.screenshot({path:out+'kidney-d.png'});
await pg2.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg2.goto('http://localhost:4445/#/courses',{waitUntil:'load'});
await wait(7000);
await pg2.screenshot({path:out+'kidney-m.png'});
await b.close(); srv.close();
