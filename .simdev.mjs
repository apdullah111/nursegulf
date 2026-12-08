import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4977;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join('/downloads/block/dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('/downloads/block/dist',u,'index.html')))return;if(send(path.join('/downloads/block/dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1500));
console.log('BTNS', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('button')).map(x=>x.textContent.trim()).filter(Boolean).slice(0,40))));
const begin=await pg.$('.sim-begin');
if(begin){ await begin.click(); await new Promise(r=>setTimeout(r,2000)); }
console.log('AFTER', JSON.stringify(await pg.evaluate(()=>({
  cab:!!document.querySelector('.sim-cabtab'),
  speed:!!document.querySelector('.sim-speed'),
  breath:document.querySelector('.sim-bay-breath')?getComputedStyle(document.querySelector('.sim-bay-breath')).transform:null,
  breathVar:(()=>{const e=document.querySelector('.sim-bay-breath');return e?getComputedStyle(e).getPropertyValue('--breath'):null})(),
  log:Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent),
}))));
await b.close(); srv.close();
