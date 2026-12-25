import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4994;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
async function enter(pg){
  await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
  for(let i=0;i<8;i++){
    const st=await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sim-modal')].find(x=>/Before you begin|Create your account/i.test(x.textContent));return {block:!!m, which:m?(/Create your account/i.test(m.textContent)?'gate':'pre'):'', bay:!!document.querySelector('.sim-bay-photo')};});
    if(st.bay&&!st.block){await wait(700);return;}
    if(st.which==='gate'){await pg.evaluate(()=>document.querySelector('.ng-overlay[data-open] [aria-label="Close"]')?.click());await wait(900);continue;}
    if(st.which==='pre'){await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());await wait(1100);continue;}
    await wait(400);
  }
  throw new Error('did not reach the bay');
}
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900,deviceScaleFactor:2});
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,160)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await enter(pg);
const click=async(sel)=>pg.evaluate((s)=>{const e=document.querySelector(s); if(!e) return false; e.click(); return true;},sel);
const clickText=async(t)=>pg.evaluate((x)=>{const e=[...document.querySelectorAll('.sim-vent button')].find(b=>b.textContent.trim()===x); if(!e) return false; e.click(); return true;},t);
await clickText('Start');
for(let i=0;i<3;i++) await pg.evaluate(()=>document.querySelector('.sim-vent [aria-label="Raise FiO2"]')?.click());
for(let i=0;i<5;i++) await pg.evaluate(()=>document.querySelector('.sim-vent [aria-label="Raise PEEP"]')?.click());
await wait(1500);
console.log('disconnect clicked', await click('.sim-vent-circuit'));
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4\u00d7'); b?.click();});
await wait(12000);
await pg.evaluate(()=>window.scrollTo(0,0)); await wait(400);
await pg.screenshot({path:'/tmp/vent-disc-top.png'});
console.log('STATE', JSON.stringify(await pg.evaluate(()=>({
  chips:[...document.querySelectorAll('.sim-alarm')].map(x=>x.textContent.trim()),
  why:document.querySelector('.sim-alarm-why')?.textContent,
  peak:document.querySelector('.sim-vent-press')?.textContent,
  spo2:document.querySelector('.nm.spo2 span')?.textContent,
  circuit:document.querySelector('.sim-vent-circuit')?.textContent,
}))));
await pg.evaluate(()=>document.querySelector('.sim-vent')?.scrollIntoView({block:'center'})); await wait(400);
await pg.screenshot({path:'/tmp/vent-disc-panel.png'});
await b.close(); srv.close();
