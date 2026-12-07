import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4392);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/heart1/'; fs.mkdirSync(out,{recursive:true});
async function run(w,h,tag){
  const pg=await b.newPage();
  const errs=[]; pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))}); pg.on('pageerror',e=>errs.push('pageerror: '+e.message));
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:4392/',{waitUntil:'load'});
  let ready=false;
  for(let i=0;i<40;i++){ await wait(400); ready=await pg.evaluate(()=>!!(window.__ngHeart&&window.__ngHeart.ready)); if(ready)break; }
  const st0=await pg.evaluate(()=>({...window.__ngHeart}));
  const el=await pg.$('.heart-stage');
  const box=el?await el.boundingBox():null;
  for(let i=0;i<6;i++){
    if(box) await pg.screenshot({path:out+tag+'-f'+i+'.png',clip:box});
    await wait(450);
  }
  const st1=await pg.evaluate(()=>({...window.__ngHeart}));
  await pg.screenshot({path:out+tag+'-page.png'});
  console.log(tag,'ready',ready,'st0',JSON.stringify(st0),'st1',JSON.stringify(st1),'errors',JSON.stringify(errs.slice(0,3)));
  await pg.close();
}
await run(1280,900,'d'); await run(390,844,'m');
await b.close(); srv.close();
