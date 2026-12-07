import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4452);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/yaws/'; fs.mkdirSync(out,{recursive:true});
const ctx=await b.createBrowserContext(); const pg=await ctx.newPage();
await pg.setViewport({width:1280,height:900});
for (let i=-10;i<=10;i++){
  const yaw=(i*0.3).toFixed(2);
  await pg.goto('http://localhost:4452/?yaw='+yaw+'#/',{waitUntil:'load'});
  await wait(2600);
  await pg.screenshot({path:out+'y'+String(i).padStart(3,'0')+'.png', clip:{x:40,y:100,width:440,height:560}});
}
console.log('done');
await b.close(); srv.close();
