import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4439);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/organs8/'; fs.mkdirSync(out,{recursive:true});
async function measure(w,h,route,tag){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:4439/'+route,{waitUntil:'load'});
  await wait(6500);
  const snap=async()=>pg.evaluate(()=>({hf:window.__ngHeart?window.__ngHeart.frames:null,sf:window.__ngScene?window.__ngScene.frames:null,t:performance.now()}));
  const a=await snap(); await wait(3000); const c=await snap();
  const dt=(c.t-a.t)/1000;
  console.log('FPS',tag,JSON.stringify({heart:a.hf!=null?+(((c.hf-a.hf)/dt).toFixed(1)):null, scene:a.sf!=null?+(((c.sf-a.sf)/dt).toFixed(1)):null}));
  await pg.screenshot({path:out+tag+'.png'});
  await pg.close();
}
await measure(1280,900,'#/','home-d');
await measure(1280,900,'#/?lite=1','home-lite-d');
await measure(1280,900,'#/courses','courses-d');
await measure(1280,900,'#/courses?lite=1','courses-lite-d');
await b.close(); srv.close();
