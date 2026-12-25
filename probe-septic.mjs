import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5057);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5057/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4'))); if(sp.asElement()) await sp.asElement().tap();
const t0=Date.now(); let out=null;
const trail=[];
for(let i=0;i<80;i++){ const st=await pg.evaluate(()=>({modal:!!document.querySelector('.sim-modal'), vf:/VF/.test(document.querySelector('.sim-vent-press')?.textContent||''), map:+document.querySelector('.nm.map span')?.textContent, hr:+document.querySelector('.nm.hr span')?.textContent})); trail.push(st.map); if(st.vf||st.modal){ out={...st, ms:Date.now()-t0}; break } await wait(1000) }
console.log('SEPTIC ARREST', JSON.stringify(out));
console.log('MAP TRAIL', trail.join(' '));
if(out){ await pg.screenshot({path:'/tmp/septic-outcome.png'}) }
// legibility: the class line on a card at 360
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Debrief|Back to the patient/.test(x.textContent)); if(b) b.click()}); await wait(400);
await pg.evaluate(()=>{const t=document.querySelector('.sim-cabtab'); if(t) t.click()}); await wait(700);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/vasopressor/i.test(b.textContent)); if(t)t.click()}); await wait(500);
const leg=await pg.evaluate(()=>[...document.querySelectorAll('.sim-item-cls')].map(e=>({text:e.textContent, client:e.clientWidth, scroll:e.scrollWidth, trunc:e.scrollWidth>e.clientWidth+1})));
console.log('CLASS LINE', JSON.stringify(leg));
await b.close(); srv.close(); process.exit(0);
