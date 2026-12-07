import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4961;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844});
const reqs=[]; pg.on('request',r=>reqs.push(r.url().split('/').pop()));
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,6000));
const st=await pg.evaluate(()=>{const el=document.getElementById('ng-bank-summary');let ok=null;try{ok=!!JSON.parse(el.textContent).counts}catch(e){ok=String(e)};return {tag:!!el,bytes:el?el.textContent.length:0,parsed:ok};});
console.log(JSON.stringify({st,reqs}));
await b.close(); srv.close();
