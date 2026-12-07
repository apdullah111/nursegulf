import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4447);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/heart13/'; fs.mkdirSync(out,{recursive:true});
const ctx=await b.createBrowserContext();
const pg=await ctx.newPage();
pg.on('pageerror',e=>console.log('PAGEERROR',e.message));
await pg.setViewport({width:1280,height:900});
const t0=Date.now();
await pg.goto('http://localhost:4447/#/',{waitUntil:'domcontentloaded'});
const clip={x:60,y:120,width:420,height:520};
for (const s of [1,4,7,10,13,16,19,22,25,28]) {
  const d=s*1000-(Date.now()-t0); if(d>0) await wait(d);
  await pg.screenshot({path:out+'sway-'+String(s).padStart(2,'0')+'.png', clip});
}
console.log('done');
await b.close(); srv.close();
