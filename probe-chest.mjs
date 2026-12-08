import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR=process.argv[2]||'dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4944);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4944/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1500);
const out=await pg.evaluate(async()=>{
  const el=document.querySelector('.sim-bay-breath')||document.querySelector('.sim-patient');
  if(!el) return {found:false};
  const sy=(e)=>{const t=getComputedStyle(e).transform; if(t==='none')return 1; const m=t.match(/matrix\(([^)]+)\)/); return m?+m[1].split(',')[3]:null;};
  let lo=9,hi=0,breaths=new Set();
  for(let i=0;i<60;i++){ const s=sy(el); lo=Math.min(lo,s); hi=Math.max(hi,s); breaths.add(el.style.getPropertyValue('--breath')||getComputedStyle(el).getPropertyValue('--breath')); await new Promise(r=>setTimeout(r,50)); }
  return {found:true, cls:el.className, minScale:+lo.toFixed(4), maxScale:+hi.toFixed(4), breathValues:[...breaths].slice(0,6)};
});
console.log('CHEST', JSON.stringify(out));
await b.close(); srv.close();
