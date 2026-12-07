import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4443);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-background-timer-throttling']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/organs11/'; fs.mkdirSync(out,{recursive:true});
async function shot(w,h,route,tag){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:4443/'+route,{waitUntil:'load'});
  await wait(7000);
  const st=await pg.evaluate(()=>({h:!!window.__ngHeart,s:!!window.__ngScene,a:!!window.__ngAnatomy}));
  console.log('STATE',tag,JSON.stringify(st));
  await pg.screenshot({path:out+tag+'.png'});
  await pg.close();
}
await shot(1280,900,'#/courses','courses-d');
await shot(1280,900,'#/scholarships','scholarships-d');
await shot(390,844,'#/courses','courses-m');
await shot(390,844,'#/scholarships','scholarships-m');
await b.close(); srv.close();
