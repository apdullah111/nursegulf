import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4981;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
for (const r of ['pathway/egypt','pathway/nclex']) {
  const pg=await b.newPage(); await pg.setViewport({width:390,height:844});
  const reqs=[]; pg.on('request',q=>{const u=q.url(); if(/index\.json/.test(u)) reqs.push(u.replace('http://localhost:'+PORT,''));});
  const bad=[]; pg.on('response',res=>{if(res.status()===404) bad.push(res.url().replace('http://localhost:'+PORT,''));});
  await pg.goto('http://localhost:'+PORT+'/nursegulf/'+r,{waitUntil:'load'}); await new Promise(x=>setTimeout(x,4000));
  console.log(r, JSON.stringify({feeds:[...new Set(reqs)],notFound:[...new Set(bad)]}));
  await pg.close();
}
await b.close(); srv.close();
