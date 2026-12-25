import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4961);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.setRequestInterception(true);
pg.on('request',async(req)=>{ if(/\.webp(\?|$)/.test(req.url())){ await wait(1800); } req.continue(); });
const t0=Date.now();
await pg.goto('http://127.0.0.1:4961/nursegulf/sim/',{waitUntil:'domcontentloaded'});
await wait(700);
const during = await pg.evaluate(()=>({overlay:!!document.querySelector('[class*=simload],[class*=sim-load],[role=status]'), body:(document.body.innerText||'').slice(0,60).replace(/\s+/g,' ')}));
await pg.screenshot({path:'/tmp/L1-overlay.png'});
let lifted=null;
for(let i=0;i<40;i++){ const n=await pg.evaluate(()=>document.querySelectorAll('[class*=simload],[class*=sim-load]').length); if(n===0){ lifted=Date.now()-t0; break } await wait(100) }
await wait(400);
const after = await pg.evaluate(()=>({begin:!!document.querySelector('.sim-begin'), bays:document.querySelectorAll('img').length}));
await pg.screenshot({path:'/tmp/L2-bay.png'});
console.log('DURING', JSON.stringify(during), '| overlay gone at', lifted, 'ms | AFTER', JSON.stringify(after));
await b.close(); srv.close(); process.exit(0);
