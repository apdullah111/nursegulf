import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4454);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900});
await pg.evaluateOnNewDocument(()=>{
  window.__log=[];
  document.addEventListener('click',e=>{window.__log.push('CAPTURE:'+(e.target.tagName||'')+'.'+(e.target.className||'')+' prevented='+e.defaultPrevented);},true);
  document.addEventListener('click',e=>{window.__log.push('BUBBLE_DOC:'+(e.target.tagName||''));},false);
  window.addEventListener('click',e=>{window.__log.push('BUBBLE_WIN');},false);
});
await pg.goto('http://localhost:4454/#/mock',{waitUntil:'load'}); await wait(2500);
await pg.click('.track-switch button:nth-child(2)'); await wait(700);
console.log('LOG', JSON.stringify(await pg.evaluate(()=>window.__log)));
// also try nav click from mock page
await pg.evaluate(()=>{window.__log=[];});
await pg.click('.nav-d button:nth-child(3)'); await wait(700);
console.log('NAVLOG', JSON.stringify(await pg.evaluate(()=>window.__log)), 'hash', await pg.evaluate(()=>location.hash));
await b.close(); srv.close();
