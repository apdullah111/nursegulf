import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4405);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/heart10/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900,deviceScaleFactor:2});
await pg.goto('http://localhost:4405/',{waitUntil:'load'});
for(let i=0;i<40;i++){ await wait(400); if(await pg.evaluate(()=>!!(window.__ngHeart&&window.__ngHeart.ready))) break; }
const el=await pg.$('.heart-stage'); const box=await el.boundingBox();
for(const [name,yaw,c] of [['front-diastole',-0.55,0],['front-systole',-0.55,1],['side-diastole',-1.35,0],['side-systole',-1.35,1]]){
  await pg.evaluate((y,k)=>{ window.__ngHeart.yaw=y; window.__ngHeart.forceContract=k; },yaw,c);
  await wait(500);
  await pg.screenshot({path:out+name+'.png',clip:box});
}
await b.close(); srv.close();
console.log('done');
