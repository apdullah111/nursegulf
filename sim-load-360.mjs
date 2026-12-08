import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4977;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(1500);
console.log(JSON.stringify(await pg.evaluate(()=>{
  const R=(s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {y:Math.round(r.y),h:Math.round(r.height),visible:r.top>=0&&r.bottom<=innerHeight};};
  const m=document.querySelector('.sim-modal'); const mi=document.querySelector('.sim-modal-in');
  return {begin:R('.sim-begin'), modal:R('.sim-modal'), card:R('.sim-modal-in'), scrollable: mi? mi.scrollHeight>mi.clientHeight : null, cardScrollH: mi?mi.scrollHeight:null, cardH: mi?Math.round(mi.getBoundingClientRect().height):null, vh:innerHeight, text:(mi?mi.innerText:'').replace(/\n+/g,' | ').slice(0,400)};
})));
await pg.screenshot({path:'/tmp/load-360.png'});
await b.close(); srv.close();
