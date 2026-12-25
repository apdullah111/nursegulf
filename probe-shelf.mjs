import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(5101);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5101/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1500);
if(!(await pg.evaluate(()=>document.querySelector('.sim-shelf')?.classList.contains('open')))){ await (await pg.$('.sim-cabtab')).tap(); await wait(800); }
await pg.evaluate(()=>{const last=[...document.querySelectorAll('.sim-cell')].pop(); last.scrollIntoView({block:'center'});}); await wait(700);
const geo=await pg.evaluate(()=>{const last=[...document.querySelectorAll('.sim-cell')].pop(); const btn=document.querySelector('.sim-examine');
  const lr=last.getBoundingClientRect(), br=btn.getBoundingClientRect();
  const overlap=!(lr.bottom<br.top||lr.top>br.bottom||lr.right<br.left||lr.left>br.right);
  return {lastRow:{top:Math.round(lr.top),bottom:Math.round(lr.bottom),txt:last.textContent.trim().slice(0,40)}, button:{top:Math.round(br.top),bottom:Math.round(br.bottom)}, overlap}});
console.log('GEOM', JSON.stringify(geo));
await pg.screenshot({path:'/downloads/shelf-bottom.png'});
await b.close(); srv.close(); process.exit(0);
