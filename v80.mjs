import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4383);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4383/',{waitUntil:'load'});
await pg.evaluate(()=>{window.__f=0;const l=()=>{window.__f++;requestAnimationFrame(l)};requestAnimationFrame(l)});
await new Promise(r=>setTimeout(r,3000));
console.log(JSON.stringify(await pg.evaluate(()=>({raf:window.__f, canvases:document.querySelectorAll('.scene3d canvas').length,
  ctxLost:(()=>{const c=document.querySelector('.scene3d canvas');if(!c)return 'none';const g=c.getContext('webgl2')||c.getContext('webgl');return g? (g.isContextLost()?'lost':'ok') : 'nocontext'})()}))));
await b.close(); srv.close();
