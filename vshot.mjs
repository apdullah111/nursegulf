import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const serve=(root,port)=>http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join(root,u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join(root,u,'index.html')))return;}
  if(send(path.join(root,'404.html')))return; r.statusCode=404;r.end('')}).listen(port);
const A=serve('/tmp/before',4941), B=serve('dist',4942);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const probe=()=>{const r=(s)=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)]};
 return {h1:r('h1'),lead:r('.hero-copy p, .lead'),canvas:r('canvas'),nav:r('header, nav'),scroll:document.documentElement.scrollHeight,text:(document.body.innerText||'').replace(/\s+/g,' ').trim().slice(0,400)}};
const out={};
for (const [tag,port] of [['old',4941],['new',4942]]) {
  for (const [w,h,t] of [[1280,900,'d'],[390,844,'m']]) {
    const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
    await pg.goto(`http://localhost:${port}/nursegulf/`,{waitUntil:'load'});
    await wait(7000); // let the model mount and draw
    out[`${tag}-${t}`]=await pg.evaluate(probe);
    await pg.screenshot({path:`/downloads/final3/shot-${tag}-${t}.png`});
    await pg.close();
  }
}
console.log(JSON.stringify(out,null,1));
await b.close(); A.close(); B.close();
