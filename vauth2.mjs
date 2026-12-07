import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4991;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'}); await new Promise(x=>setTimeout(x,6000));
const out=await pg.evaluate(()=>({load:Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
 auth:performance.getEntriesByType('resource').filter(r=>/auth\//.test(r.name)).map(r=>({f:r.name.split('/').pop(),start:Math.round(r.startTime)})),
 nav:Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd)}));
console.log(JSON.stringify(out));
await b.close(); srv.close();
