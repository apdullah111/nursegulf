import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(5099);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5099/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1500);
if(!(await pg.evaluate(()=>document.querySelector('.sim-shelf')?.classList.contains('open')))){ await (await pg.$('.sim-cabtab')).tap(); await wait(800); }
const g=await pg.evaluate(()=>{const x=document.querySelector('.sim-cell .sim-item'); const r=x.getBoundingClientRect(); return {cx:r.left+r.width/2, cy:r.top+r.height/2}});
await pg.touchscreen.tap(g.cx,g.cy); await wait(900);
console.log(JSON.stringify(await pg.evaluate(()=>{
  const row=document.querySelector('.sim-dests');
  const shelf=document.querySelector('.sim-shelf');
  const rr=row?row.getBoundingClientRect():null, sr=shelf?shelf.getBoundingClientRect():null;
  return {viewportH:window.innerHeight, row: rr?{top:Math.round(rr.top),bottom:Math.round(rr.bottom),left:Math.round(rr.left),right:Math.round(rr.right)}:null,
    shelf: sr?{top:Math.round(sr.top),bottom:Math.round(sr.bottom),scrollTop:shelf.scrollTop,scrollH:shelf.scrollHeight,clientH:shelf.clientHeight}:null,
    docScroll:{y:window.scrollY,h:document.documentElement.scrollHeight}};
})));
await pg.screenshot({path:'/downloads/dest-offscreen.png'});
await b.close(); srv.close(); process.exit(0);
