import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4394);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/heart3/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900,deviceScaleFactor:2});
await pg.goto('http://localhost:4394/',{waitUntil:'load'});
for(let i=0;i<40;i++){ await wait(400); if(await pg.evaluate(()=>!!(window.__ngHeart&&window.__ngHeart.ready))) break; }
await pg.evaluate(()=>{ window.__ngHeart.yaw = -0.55; });
const el=await pg.$('.heart-stage'); const box=await el.boundingBox();
const samples=[];
for(let i=0;i<9;i++){
  await pg.screenshot({path:out+'c'+i+'.png',clip:box});
  samples.push(await pg.evaluate(()=>({c:window.__ngHeart.contract,f:window.__ngHeart.frames})));
  await wait(120);
}
console.log('SAMPLES',JSON.stringify(samples));
await b.close(); srv.close();
