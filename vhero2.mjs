import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=5071;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,3000));
const out=await pg.evaluate(()=>{
  const hero=document.querySelector('.hero');
  const kids=[...hero.children].map(c=>{const b=c.getBoundingClientRect();return {cls:c.className,x:Math.round(b.x),w:Math.round(b.width),y:Math.round(b.y),h:Math.round(b.height)}});
  const cs=getComputedStyle(hero);
  const copy=document.querySelector('.hero-copy'); const cb=copy.getBoundingClientRect();
  return {cols:cs.gridTemplateColumns, wrapW:Math.round(document.querySelector('.wrap').getBoundingClientRect().width), kids, copy:{w:Math.round(cb.width),x:Math.round(cb.x)}, copyStyle:{max:getComputedStyle(copy).maxWidth}};
});
console.log(JSON.stringify(out,null,1));
await b.close(); srv.close();
