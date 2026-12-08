import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const MODE = process.argv[2] || '1280';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=MODE==='360'?4998:4997;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js') && process.env.NOPATCH !== '1')buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport(MODE==='360'?{width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true}:{width:1280,height:1400,deviceScaleFactor:2});
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,200)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
for(let i=0;i<8;i++){
  const st=await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sim-modal')].find(x=>/Before you begin|Create your account/i.test(x.textContent));return {block:!!m, which:m?(/Create your account/i.test(m.textContent)?'gate':'pre'):'', bay:!!document.querySelector('.sim-bay-photo')};});
  if(st.bay&&!st.block){await wait(700);break;}
  if(st.which==='gate'){await pg.evaluate(()=>document.querySelector('.ng-overlay[data-open] [aria-label="Close"]')?.click());await wait(900);continue;}
  if(st.which==='pre'){await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());await wait(1100);continue;}
  await wait(400);
}
const read=(pg)=>pg.evaluate(()=>({
  hr:document.querySelector('.nm.hr span')?.textContent, map:document.querySelector('.nm.map span')?.textContent, spo2:document.querySelector('.nm.spo2 span')?.textContent,
  alarms:[...document.querySelectorAll('.sim-alarm')].map(x=>x.textContent.trim()),
  why:document.querySelector('.sim-alarm-why')?.textContent.trim()||'',
  rhythm:document.querySelector('.sim-defib .sim-vent-press')?.textContent||'',
  log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-4)}));
// a circuit left off: the saturation falls, and the arrest is what that does to the heart
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-vent button')].find(x=>x.textContent.trim()==='Start'); b?.click();});
await wait(500);
await pg.evaluate(()=>document.querySelector('.sim-vent-circuit')?.click());
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4\u00d7'); b?.click();});
let vf=false;
for(let i=0;i<70;i++){ await wait(1500); const r=await read(pg); if(r.alarms.some(a=>/Ventricular fibrillation/.test(a))){ console.log('VF at', (i*1.5).toFixed(0),'s real', JSON.stringify(r)); vf=true; break; } }
if(!vf) console.log('no VF; last', JSON.stringify(await read(pg)));
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-defib button')].find(x=>x.textContent.trim()==='1 mg IV'); b?.click();});
await wait(700);
console.log('early adrenaline log', JSON.stringify((await read(pg)).log));
const clickIn=(sel,txt)=>pg.evaluate((s,t)=>{const e=[...document.querySelectorAll(s)].find(x=>x.textContent.trim()===t); if(!e) return false; e.click(); return true;},sel,txt);
console.log('compressions', await clickIn('.sim-defib button','Start compressions'));
await wait(2000);
console.log('charge', await clickIn('.sim-defib button','Charge'));
await wait(800);
if(MODE==='360'){
  const geo=await pg.evaluate(()=>{const btn=[...document.querySelectorAll('.sim-defib button')].find(x=>x.textContent.trim()==='Shock'); if(!btn) return {found:false}; const r=btn.getBoundingClientRect(); return {found:true,x:Math.round(r.x),w:Math.round(r.width),inView:r.x>=0&&r.right<=innerWidth,disabled:btn.disabled,docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};});
  console.log('shock geometry', JSON.stringify(geo));
}
await pg.evaluate(()=>document.querySelector('.sim-defib')?.scrollIntoView({block:'center'})); await wait(600);
if(MODE==='1280'){ await pg.evaluate(()=>window.scrollTo(0,0)); await wait(800); await pg.screenshot({path:'/tmp/defib-vf-top-1280.png'}); await pg.evaluate(()=>document.querySelector('.sim-defib')?.scrollIntoView({block:'center'})); await wait(600); }
await pg.screenshot({path:`/tmp/defib-vf-${MODE}.png`});
console.log('shock', await clickIn('.sim-defib button','Shock'));
await wait(3000);
console.log('after', JSON.stringify(await read(pg)));
await pg.screenshot({path:`/tmp/defib-after-${MODE}.png`});
await b.close(); srv.close();
