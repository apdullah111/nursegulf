import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5096);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5096/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1200);
const atTop=await pg.evaluate(()=>{const s=document.querySelector('.sim-vstrip'); return {present:!!s, monBottom:Math.round(document.querySelector('.sim-mon').getBoundingClientRect().bottom)}});
console.log('TOP',JSON.stringify(atTop));
// scroll to the dock: the monitor leaves the viewport
await pg.evaluate(()=>window.scrollTo(0, document.body.scrollHeight)); await wait(700);
const st=await pg.evaluate(()=>{
  const s=document.querySelector('.sim-vstrip'); const mon=document.querySelector('.sim-mon');
  const chips=[...document.querySelectorAll('.sim-alarm')].map(e=>({t:e.textContent.trim().slice(0,18),r:e.getBoundingClientRect()}));
  const r=s?.getBoundingClientRect();
  const hit=r?chips.filter(c=>Math.min(r.right,c.r.right)-Math.max(r.left,c.r.left)>0 && Math.min(r.bottom,c.r.bottom)-Math.max(r.top,c.r.top)>0).length:null;
  const vals=s?[...s.querySelectorAll('span')].map(x=>x.textContent.trim()):[];
  const monVals=[...document.querySelectorAll('.sim-mon b')].map(x=>x.textContent.trim()).slice(0,6);
  return {present:!!s, text:vals, pos:s?getComputedStyle(s).position:null, rect:r?{t:Math.round(r.top),b:Math.round(r.bottom)}:null, overlapsChips:hit, monInView: mon? mon.getBoundingClientRect().bottom>0 : null, monVals};
});
console.log('BOTTOM',JSON.stringify(st));
console.log('MON', JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-mon').innerText.replace(/\n+/g,' / ').slice(0,160))));
await pg.screenshot({path:'/tmp/strip.png'});
await b.close(); srv.close(); process.exit(0);
