import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4407);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/heart11/'; fs.mkdirSync(out,{recursive:true});
async function run(w,h,tag){
  const pg=await b.newPage();
  const errs=[]; pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))}); pg.on('pageerror',e=>errs.push('pageerror: '+e.message));
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  const t0=Date.now();
  await pg.goto('http://localhost:4407/',{waitUntil:'load'});
  for(let i=0;i<30;i++){ await wait(400); if(await pg.evaluate(()=>!!(window.__ngHeart&&window.__ngHeart.ready))) break; }
  const info=await pg.evaluate(()=>({ready:!!(window.__ngHeart&&window.__ngHeart.ready),frames:window.__ngHeart&&window.__ngHeart.frames,tris:window.__ngHeart&&window.__ngHeart.tris,draws:window.__ngHeart&&window.__ngHeart.draws,docW:document.documentElement.scrollWidth,svg:!!document.querySelector('.heart-svg')}));
  console.log(tag,JSON.stringify(info),'ms',Date.now()-t0,'errs',JSON.stringify(errs.slice(0,3)));
  await pg.screenshot({path:out+tag+'-top.png'});
  await pg.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  await wait(600);
  await pg.screenshot({path:out+tag+'-bottom.png'});
  await pg.close();
}
await run(1280,900,'d'); await run(390,844,'m');
await b.close(); srv.close();
