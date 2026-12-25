import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const MODE = process.argv[2] || 'alarm';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=MODE==='thumb'?4994:4995;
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
const read=(pg)=>pg.evaluate(()=>({
  peak:document.querySelector('.sim-vent-press')?.textContent||'',
  alarms:[...document.querySelectorAll('.sim-alarm')].map(x=>x.textContent.trim()),
  why:document.querySelector('.sim-alarm-why')?.textContent.trim()||'',
  log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-5)
}));
const pg=await b.newPage();
const vp = MODE==='thumb' ? {width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true} : {width:1280,height:900,deviceScaleFactor:2};
await pg.setViewport(vp);
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,200)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await enter(pg);
const clickText=async(txt)=>{const ok=await pg.evaluate((t)=>{const e=[...document.querySelectorAll('.sim-vent button')].find(x=>x.textContent.trim()===t); if(!e) return false; e.click(); return true;},txt); await wait(250); return ok;};
console.log('vent start', await clickText('Start'));
if(MODE==='strip'){
  await wait(800);
  await pg.evaluate(()=>document.querySelector('.sim-vent-circuit')?.click());
  await wait(1500);
  await pg.evaluate(()=>document.querySelector('.sim-vent')?.scrollIntoView({block:'center'})); await wait(700);
  const box=await pg.evaluate(()=>{const el=document.querySelector('.sim-alarms'); if(!el) return {found:false}; const r=el.getBoundingClientRect(); const h=document.querySelector('header.top').getBoundingClientRect(); return {found:true,top:Math.round(r.top),bottom:Math.round(r.bottom),headerBottom:Math.round(h.bottom),text:el.textContent.trim().slice(0,80)};});
  console.log('strip',JSON.stringify(box));
  await pg.screenshot({path:'/tmp/airway-strip-1280.png'});
} else if(MODE==='thumb'){
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4\u00d7'); b?.click();});
  await wait(1500);
  await pg.evaluate(()=>document.querySelector('.sim-vent')?.scrollIntoView({block:'center'})); await wait(600);
  const geo=await pg.evaluate(()=>{
    const btn=[...document.querySelectorAll('.sim-vent button')].find(x=>x.textContent.trim()==='Suction the tube');
    if(!btn) return {found:false};
    const r=btn.getBoundingClientRect();
    return {found:true, x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), vw:innerWidth, vh:innerHeight, inView:r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight, docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
  });
  console.log('suction button geometry', JSON.stringify(geo));
  await pg.screenshot({path:'/tmp/airway-thumb-360.png'});
} else {
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4\u00d7'); b?.click();});
  let tries=0, hit=false;
  while(tries<95){
    await wait(1500); tries++;
    const r=await read(pg);
    if(r.alarms.some(a=>/Peak pressure/.test(a))){console.log('peak alarm at',(tries*1.5).toFixed(0),'s real',JSON.stringify(r));hit=true;break;}
  }
  if(!hit) console.log('no peak alarm; last state', JSON.stringify(await read(pg)));
  await pg.evaluate(()=>document.querySelector('.sim-vent')?.scrollIntoView({block:'center'})); await wait(600);
  await pg.screenshot({path:'/tmp/airway-alarm-1280.png'});
  const ok=await clickText('Suction the tube'); console.log('suction clicked',ok);
  await wait(4000);
  console.log('after',JSON.stringify(await read(pg)));
  await pg.screenshot({path:'/tmp/airway-after-1280.png'});
}
await b.close(); srv.close();
