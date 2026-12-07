import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4963;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;
  if(send(path.join('dist','index.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
await wait(2500);
const dump=async(t)=>console.log(t, JSON.stringify(await pg.evaluate(()=>({
  begins:[...document.querySelectorAll('.sim-begin')].length,
  modals:[...document.querySelectorAll('.sim-modal, [class*=modal], dialog')].map(m=>m.className).slice(0,4),
  closes:[...document.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label')).filter(x=>/clos|dism/i.test(x)),
  h2:[...document.querySelectorAll('h2')].map(x=>x.textContent).slice(0,3),
}))));
await dump('start');
await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());
await wait(1200);
await dump('afterBegin');
await pg.screenshot({path:'/tmp/dbg3.png'});
await pg.close(); await b.close(); srv.close();
