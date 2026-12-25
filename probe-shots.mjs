import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4906);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4906/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin');
await pg.screenshot({path:'/tmp/t-brief.png'});
await (await pg.$('.sim-begin')).tap(); await wait(1400);
await pg.screenshot({path:'/tmp/t-bay.png'});
/* the limits panel */
const lim=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-monctl .mc')].find(b=>/Limits/.test(b.textContent)));
if(lim.asElement()){ await lim.asElement().tap(); await wait(500); await pg.screenshot({path:'/tmp/t-limits.png'}); await lim.asElement().tap(); await wait(300); }
/* the cupboard, drawer open, tabs */
const cab=await pg.$('.sim-cabtab'); if(cab){ await cab.tap(); await wait(900); await pg.screenshot({path:'/tmp/t-cupboard.png'}); }
const m=await pg.evaluate(()=>({cats:[...document.querySelectorAll('.sim-cats button')].map(x=>({t:x.textContent.trim().slice(0,18),h:Math.round(x.getBoundingClientRect().height)})).slice(0,3),
  fade:document.querySelector('.sim-cats-wrap')?.getAttribute('data-fade'),
  scroll:Math.round(document.querySelector('.sim-cats')?.scrollLeft||0)}));
console.log('CATS', JSON.stringify(m));
/* the vent, on */
const vs=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-vent button')].find(b=>/^Start/.test(b.textContent.trim())));
if(vs.asElement()){ await vs.asElement().tap(); await wait(700); }
await pg.evaluate(()=>document.querySelector('.sim-vent')?.scrollIntoView({block:'center'})); await wait(500);
await pg.screenshot({path:'/tmp/t-vent.png'});
const vent=await pg.evaluate(()=>{const s=[...document.querySelectorAll('.sim-vent button')].map(b=>{const r=b.getBoundingClientRect();return {t:(b.getAttribute('aria-label')||b.textContent).trim().slice(0,16),w:Math.round(r.width),h:Math.round(r.height)}});return s.slice(0,8)});
console.log('VENT', JSON.stringify(vent));
await b.close(); srv.close();
