import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5017);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5017/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(800);
await (await pg.$('.sim-cabtab')).tap(); await wait(800);
const cardPoint=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); const r=c.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2), y:Math.round(r.y+Math.min(40,r.height/2))}});
console.log('card at', JSON.stringify(cardPoint));
await (await pg.$('.sim-cabtab')).tap(); await wait(900);
console.log('CLOSED hit test at the card point:', JSON.stringify(await pg.evaluate((p)=>{const hit=document.elementFromPoint(p.x,p.y); const items=document.querySelectorAll('.sim-items'); return {hit:hit?hit.tagName+'.'+(hit.className||'').toString().slice(0,40):'none', itemsDisplay:[...items].map(e=>getComputedStyle(e).display), anyItem:document.querySelectorAll('.sim-item').length}}, cardPoint)));
console.log('CLOSED column sweep:', JSON.stringify(await pg.evaluate(()=>{const out=[]; for(let y=200;y<=760;y+=60){const h=document.elementFromPoint(180,y); out.push(y+':'+(h?h.tagName+'.'+(h.className||'').toString().split(' ')[0]:'none'))} return out})));
await pg.screenshot({path:'/tmp/closed.png'});
await b.close(); srv.close(); process.exit(0);
