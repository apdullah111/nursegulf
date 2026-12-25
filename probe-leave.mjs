import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5099);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5099/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
await pg.evaluate(()=>window.scrollTo(0, document.body.scrollHeight)); await wait(500);
const leave=await pg.evaluate(()=>{const l=[...document.querySelectorAll('button')].find(b=>/Leave the bay/i.test(b.textContent)); if(!l) return null; const r=l.getBoundingClientRect(); const cs=getComputedStyle(l); const at=document.elementFromPoint(r.x+r.width/2, r.y+r.height/2); return {rect:{t:Math.round(r.top),b:Math.round(r.bottom)}, bg:cs.backgroundColor, blur:cs.backdropFilter, topmost:at?.tagName+'.'+(at?.className||'').toString().slice(0,24), isLeave:at===l}});
console.log('LEAVE', JSON.stringify(leave));
await pg.screenshot({path:'/tmp/leave.png'});
// the long class string in the drug card at 360
await pg.evaluate(()=>window.scrollTo(0,0)); await wait(300);
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/vasopressor/i.test(b.textContent)); if(t)t.click()}); await wait(500);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); c?.querySelector('.sim-item')?.click()}); await wait(800);
const card=await pg.evaluate(()=>{const t=document.body.innerText; const m=t.match(/Vasopressor[^\n]*/g); const els=[...document.querySelectorAll('*')].filter(e=>e.children.length===0&&/Vasopressor ·/.test(e.textContent||'')); return {seen:m?m.slice(0,3):[], measured:els.map(e=>({text:e.textContent.trim().slice(0,60), client:e.clientWidth, scroll:e.scrollWidth, trunc:e.scrollWidth>e.clientWidth+1}))}});
console.log('CLASS IN CARD', JSON.stringify(card));
await pg.screenshot({path:'/tmp/card.png'});
await b.close(); srv.close(); process.exit(0);
