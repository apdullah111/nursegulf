import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=5011;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'});
for (const t of [2000,4000,8000]) { await new Promise(r=>setTimeout(r,t===2000?2000:t-(t===4000?2000:4000))); }
const st=await pg.evaluate(()=>{const el=document.querySelector('.heart-canvas');const c=el&&el.querySelector('canvas');
 return {cls:el?el.className:null, anim:c?getComputedStyle(c).animationName:null, dur:c?getComputedStyle(c).animationDuration:null, frames:(window).__ngHeart?{...window.__ngHeart}:null};});
console.log(JSON.stringify(st));
await b.close(); srv.close();
