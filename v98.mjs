import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4435);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/organs6/'; fs.mkdirSync(out,{recursive:true});
async function run(w,h,tag,route,name){
  const pg=await b.newPage();
  const errs=[]; pg.on('console',m=>{const t=m.text(); if(t.includes('[anatomy]')||t.includes('[scene]'))console.log(tag,name,'LOG',t); if(m.type()==='error')errs.push(t.slice(0,150))}); pg.on('pageerror',e=>errs.push('pageerror: '+e.message));
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:4435/'+route,{waitUntil:'load'});
  await wait(6000);
  const snap=async()=>pg.evaluate(()=>({hf:window.__ngHeart?window.__ngHeart.frames:null,sf:window.__ngScene?window.__ngScene.frames:null,t:performance.now()}));
  const a=await snap(); await wait(3000); const c=await snap();
  const dt=(c.t-a.t)/1000;
  const fps={heart:a.hf!=null?+(((c.hf-a.hf)/dt).toFixed(1)):null, scene:a.sf!=null?+(((c.sf-a.sf)/dt).toFixed(1)):null};
  console.log(tag,name,JSON.stringify(fps),'errs',JSON.stringify(errs.slice(0,2)));
  await pg.screenshot({path:out+tag+'-'+name+'.png'});
  await pg.close();
}
await run(1280,900,'d','#/','home');
await run(1280,900,'d','#/courses','courses');
await run(1280,900,'d','#/scholarships','scholarships');
await run(390,844,'m','#/','home');
await run(390,844,'m','#/courses','courses');
await run(1280,900,'d','#/events','events-baseline');
await run(390,844,'m','#/events','events-baseline');
await run(1280,900,'d','#/scholarships','scholarships');
await run(390,844,'m','#/scholarships','scholarships');
await b.close(); srv.close();
