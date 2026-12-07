import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4444);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage();
pg.on('console',m=>console.log('CONSOLE',m.type(),m.text()));
pg.on('pageerror',e=>console.log('PAGEERROR',e.message));
pg.on('requestfailed',r=>console.log('REQFAIL',r.url(),r.failure()?.errorText));
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4444/#/courses',{waitUntil:'load'});
await new Promise(r=>setTimeout(r,7000));
console.log('ANAT', JSON.stringify(await pg.evaluate(()=>window.__ngAnatomy||null)));
await b.close(); srv.close();
