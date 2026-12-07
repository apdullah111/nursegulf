import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=Number(process.argv[2]||5051);
const tag=process.argv[3]||'before';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
for (const [w,h] of [[1280,900],[1440,900],[390,844]]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,5000));
  const el=await pg.$('.hero-copy'); if(el) await el.screenshot({path:`/downloads/final3/hero-${tag}-${w}.png`});
  const lines=await pg.evaluate(()=>{const h=document.querySelector('h1'); if(!h) return null; const r=document.createRange(); r.selectNodeContents(h);
    const rects=[...r.getClientRects()].map(x=>Math.round(x.width)); return {w:Math.round(h.getBoundingClientRect().width),lines:rects.length,widths:rects};});
  console.log(w, JSON.stringify(lines));
  await pg.close();
}
await b.close(); srv.close();
