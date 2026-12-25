import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5091);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5091/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1300);
const acts=()=>pg.evaluate(()=>[...document.querySelectorAll('.l')].map(e=>e.textContent.replace(/\s+/g,' ').trim()));
await (await pg.$('.sim-cabtab')).tap(); await wait(650);
const search=async(q)=>{ await pg.evaluate((q)=>{const i=document.querySelector('input[aria-label="Search the cupboard"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,q); i.dispatchEvent(new Event('input',{bubbles:true}))},q); await wait(550); };
const tapCell=async(re)=>{ const h=await pg.evaluateHandle((re)=>[...document.querySelectorAll('.sim-cell')].find(x=>new RegExp(re,'i').test(x.textContent)).querySelector('.sim-give'),re); await h.tap(); await wait(850); };
const tapDest=async(re)=>{ const h=await pg.evaluateHandle((re)=>[...document.querySelectorAll('.sim-dests button')].find(b=>new RegExp(re,'i').test(b.textContent)),re); const isEl=await h.evaluate(e=>!!e); if(!isEl){console.log('NODEST',re); return false;} await h.tap(); await wait(900); return true; };
// access
await search('cannula');
await tapCell('Peripheral cannula'); await tapDest('back of the hand');
// fluid
await search('');
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Fluids/i.test(x.textContent.trim())).click()}); await wait(500);
await tapCell('crystalloid'); await tapDest('hook');
// drug
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Vasopressors/i.test(x.textContent.trim())).click()}); await wait(500);
await tapCell('Noradrenaline'); await tapDest('Channel A'); await wait(600);
console.log('PUMP AFTER DEST TAP', JSON.stringify(await pg.evaluate(()=>({name:document.querySelector('.sim-pump-name')?.textContent?.trim(), rate:document.querySelector('.sim-pump-rate')?.textContent?.trim()||null, body:[...document.querySelectorAll('.sim-pump')].map(p=>p.textContent.replace(/\s+/g,' ').trim().slice(0,60))}))));
// the same channel reached by clicking the pump card itself
await pg.evaluate(()=>{const p=[...document.querySelectorAll('.sim-pump')][0]; p.click()}); await wait(900);
console.log('PUMP AFTER CARD CLICK', JSON.stringify(await pg.evaluate(()=>({name:document.querySelector('.sim-pump-name')?.textContent?.trim(), rate:document.querySelector('.sim-pump-rate')?.textContent?.trim()||null}))));
// how far offscreen is the pump with the drawer open, and does the dock scroll
const geo=await pg.evaluate(()=>{const p=document.querySelector('.sim-pump'); const r=p.getBoundingClientRect();
  let el=p.parentElement, chain=[];
  while(el&&el!==document.body){const cs=getComputedStyle(el); if(cs.overflowY==='auto'||cs.overflowY==='scroll') chain.push({cls:(el.className||'').toString().slice(0,24), client:el.clientHeight, scroll:el.scrollHeight}); el=el.parentElement;}
  return {top:Math.round(r.top), bottom:Math.round(r.bottom), vh:innerHeight, offscreenBy:Math.max(0, Math.round(r.bottom-innerHeight)), scrollables:chain, docScroll:{h:document.documentElement.scrollHeight, y:Math.round(scrollY)}}});
await pg.evaluate(()=>window.scrollTo(0,0)); await wait(600);
const geoTop=await pg.evaluate(()=>{const p=document.querySelector('.sim-pump'); const r=p.getBoundingClientRect(); return {top:Math.round(r.top), bottom:Math.round(r.bottom), vh:innerHeight, offscreenBy:Math.max(0,Math.round(r.bottom-innerHeight)), y:Math.round(scrollY)}});
console.log('PUMP AT TOP', JSON.stringify(geoTop));
console.log('PUMP GEO', JSON.stringify(geo));
console.log('ACTS', JSON.stringify(await acts()));
// debrief
await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(x=>/Debrief this run/i.test(x.textContent))?.click()}); await wait(1400);
const d=await pg.evaluate(()=>{const t=document.body.innerText; const i=t.indexOf('What you did'); const seg=i>=0?t.slice(i,i+420):''; return {seg:seg.replace(/\n+/g,' / '), never:(t.match(/And what you never did:[^\n]*/)||[''])[0]}});
console.log('DEBRIEF', JSON.stringify(d));
await pg.screenshot({path:'/tmp/debrief2.png'});
await b.close(); srv.close(); process.exit(0);
