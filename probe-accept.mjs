import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5093);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5093/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/Lines and access/i.test(b.textContent)); if(t)t.click()}); await wait(500);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); c?.querySelector('.sim-give')?.click()}); await wait(600);
const dests=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); return [...c.querySelectorAll('.sim-dest')].map(b=>b.textContent.trim())});
console.log('CANNULA DEST ORDER', JSON.stringify(dests));
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); const b=[...c.querySelectorAll('.sim-dest')].find(x=>/site in the back/i.test(x.textContent)); b?.click()}); await wait(600);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/Fluids/i.test(b.textContent)); if(t)t.click()}); await wait(400);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/crystalloid|chloride/i.test(x.textContent)); c?.querySelector('.sim-give')?.click()}); await wait(400);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/crystalloid|chloride/i.test(x.textContent)); const b=[...c.querySelectorAll('.sim-dest')].find(x=>/hook/i.test(x.textContent)); b?.click()}); await wait(1600);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/vasopressor/i.test(b.textContent)); if(t)t.click()}); await wait(450);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); c?.querySelector('.sim-item')?.click()}); await wait(600);
await pg.evaluate(()=>{document.querySelectorAll('.sim-pump')[0]?.click()}); await wait(600);
await pg.evaluate(()=>{document.querySelectorAll('.sim-pump-go')[0]?.click()}); await wait(400);
console.log('PUMP', JSON.stringify(await pg.evaluate(()=>({name:document.querySelectorAll('.sim-pump-name')[0]?.textContent, rate:document.querySelectorAll('.sim-pump-rate')[0]?.textContent.replace(/\s+/g,' ').trim(), go:document.querySelectorAll('.sim-pump-go')[0]?.textContent, led:!!document.querySelector('.sim-pump-led.on'), map:+document.querySelector('.nm.map span')?.textContent}))));
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4'))); if(sp.asElement()) await sp.asElement().tap();
await wait(9000);
const after=await pg.evaluate(()=>({map:+document.querySelector('.nm.map span')?.textContent, hr:+document.querySelector('.nm.hr span')?.textContent, name:document.querySelectorAll('.sim-pump-name')[0]?.textContent, rate:document.querySelectorAll('.sim-pump-rate')[0]?.textContent.replace(/\s+/g,' ').trim(), chips:[...document.querySelectorAll('.sim-alarms span')].map(s=>s.textContent.trim())}));
console.log('AFTER 9s AT 4x', JSON.stringify(after));
// close the cupboard so the dock is visible: the acceptance frame has to show the pump
// naming the drug and a number moving, and the open drawer covers both
await pg.evaluate(()=>{const t=document.querySelector('.sim-cabtab'); if(t) t.click()}); await wait(800);
const dock=await pg.evaluate(()=>({names:[...document.querySelectorAll('.sim-pump-name')].map(e=>e.textContent), rates:[...document.querySelectorAll('.sim-pump-rate')].map(e=>e.textContent.replace(/\s+/g,' ').trim()), map:+document.querySelector('.nm.map span')?.textContent}));
console.log('DOCK VISIBLE', JSON.stringify(dock));
await pg.evaluate(()=>window.scrollTo(0, document.body.scrollHeight)); await wait(600);
const vis=await pg.evaluate(()=>{const p=document.querySelector('.sim-pump'); const r=p?.getBoundingClientRect(); return r?{top:Math.round(r.top),bottom:Math.round(r.bottom),vh:innerHeight}:null});
console.log('PUMP IN VIEW', JSON.stringify(vis));
await pg.screenshot({path:'/tmp/accept-dock.png'});
await b.close(); srv.close(); process.exit(0);
