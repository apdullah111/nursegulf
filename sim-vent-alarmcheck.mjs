import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4993;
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
const read=(pg)=>pg.evaluate(()=>({peak:document.querySelector('.sim-vent-press')?.textContent, rows:[...document.querySelectorAll('.sim-vent-row')].map(r=>r.textContent.trim()), log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-6)}));
for (const vp of [{w:1280,h:900,d:2}]) {
  const pg=await b.newPage();
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:vp.d,isMobile:!!vp.m,hasTouch:!!vp.m});
  pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,160)));
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await enter(pg);
  const clickText=async(txt)=>{const ok=await pg.evaluate((t)=>{const e=[...document.querySelectorAll('.sim-vent button')].find(x=>x.textContent.trim()===t); if(!e) return false; e.click(); return true;},txt); await wait(250); return ok;};
  const clickLabel=async(lab)=>{const ok=await pg.evaluate((l)=>{const e=document.querySelector('.sim-vent [aria-label="'+l+'"]'); if(!e) return false; e.click(); return true;},lab); await wait(200); return ok;};
  console.log(vp.w,'start', await clickText('Start'));
  for(let i=0;i<3;i++) await clickLabel('Raise FiO2');
  for(let i=0;i<5;i++) await clickLabel('Raise PEEP');
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4\u00d7'); b?.click();});
  await wait(9000);
  await pg.evaluate(()=>document.querySelector('.sim-vent')?.scrollIntoView({block:'center'})); await wait(500);
  await pg.screenshot({path:`/tmp/vent-on-${vp.w}.png`});
  console.log(vp.w,'ON', JSON.stringify(await read(pg)));
  for(let i=0;i<10;i++) await clickLabel('Raise PEEP');
  for(let i=0;i<8;i++) await clickLabel('Raise tidal volume');
  await wait(7000);
  await pg.evaluate(()=>window.scrollTo(0,0)); await wait(500);
  await pg.screenshot({path:`/tmp/vent-alarm-${vp.w}.png`});
  console.log(vp.w,'ALARM', JSON.stringify(await pg.evaluate(()=>({chips:[...document.querySelectorAll('.sim-alarm-chip, .sim-alarms li, .sim-alarm')].map(x=>x.textContent.trim()), log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-4)}))));
  await pg.close();
}
await b.close(); srv.close();
