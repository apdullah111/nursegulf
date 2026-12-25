import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(5095);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5095/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1400);
if(!(await pg.evaluate(()=>document.querySelector('.sim-shelf')?.classList.contains('open')))){ await (await pg.$('.sim-cabtab')).tap(); await wait(800); }
const cells=await pg.evaluate(()=>{const cs=[...document.querySelectorAll('.sim-cell')]; return cs.slice(0,4).map(c=>({txt:c.textContent.slice(0,30), cls:c.className, btns:c.querySelectorAll('button').length}))});
console.log('CELLS', JSON.stringify(cells).slice(0,400));
const probe=await pg.evaluate(()=>{const cells=[...document.querySelectorAll('.sim-cell')]; const c=cells.find(x=>/Noradrenaline/i.test(x.textContent)); if(!c) return {err:'nocell'};
  const b=[...c.querySelectorAll('button')]; return {n:b.length, info:b.map(x=>{const r=x.getBoundingClientRect(); const cx=r.left+r.width/2, cy=r.top+r.height/2; const at=document.elementFromPoint(cx,cy); return {cls:x.className, txt:x.textContent.trim().slice(0,20), w:Math.round(r.width), h:Math.round(r.height), cx:Math.round(cx), cy:Math.round(cy), topmost:at?(at.className||at.tagName):'none', reach:at===x||x.contains(at)}})}});
console.log('BTNS', JSON.stringify(probe).slice(0,700));
await b.close(); srv.close(); process.exit(0);
