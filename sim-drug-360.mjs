import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4991;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);
  if(f.endsWith('ng-auth.js')) buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));
  r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
async function enter(pg){
  await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
  for(let i=0;i<8;i++){
    const st=await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sim-modal')].find(x=>/Before you begin|Create your account/i.test(x.textContent));return {block:!!m, which:m?(/Create your account/i.test(m.textContent)?'gate':'pre'):'', bay:!!document.querySelector('.sim-bay-photo')};});
    if(st.bay&&!st.block){await wait(800);return;}
    if(st.which==='gate'){await pg.evaluate(()=>document.querySelector('.ng-overlay[data-open] [aria-label="Close"]')?.click());await wait(1000);continue;}
    if(st.which==='pre'){await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());await wait(1200);continue;}
    await wait(400);
  }
  throw new Error('did not reach the bay');
}
const center=(pg,sel)=>pg.evaluate((s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),w:Math.round(r.width),h:Math.round(r.height)};},sel);
const cat=(pg,re)=>pg.evaluate((r)=>{const t=[...document.querySelectorAll('.sim-cats button')].find(x=>new RegExp(r,'i').test(x.textContent)); if(!t) return false; t.scrollIntoView({block:'center'}); t.click(); return true;},re.source);
async function tileByText(pg,re){
  await pg.evaluate((r)=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent)); e?.scrollIntoView({block:'center'});},re.source);
  await wait(320);
  return pg.evaluate((r)=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent)); if(!e) return null; const b=e.getBoundingClientRect(); return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),t:e.textContent.trim().slice(0,24), hit:(document.elementFromPoint(Math.round(b.x+b.width/2),Math.round(b.y+b.height/2))||{}).className};},re.source);
}
async function press(pg,re){
  await pg.evaluate((r)=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent)); e?.scrollIntoView({block:'center'});},re.source);
  await wait(300);
  for(let attempt=0; attempt<3; attempt++){
    const hit = await pg.evaluate((r)=>{
      const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent));
      if(!e) return {err:'no tile'};
      const b=e.getBoundingClientRect(); const x=Math.round(b.x+b.width/2), y=Math.round(b.y+b.height/2);
      const at=document.elementFromPoint(x,y); const tile=at&&at.closest?at.closest('.sim-item'):null;
      return {x,y, over: tile? tile.textContent.trim().slice(0,20):null, ok: tile===e};
    }, re.source);
    if(hit.err) throw new Error('tile '+re.source+' '+hit.err);
    if(!hit.ok){ await wait(250); continue; }
    await pg.mouse.move(hit.x,hit.y); await pg.mouse.down(); await wait(320);
    return;
  }
  throw new Error('could not put the pointer on '+re.source);
}
async function dropOn(pg,zoneSel){
  const to = await center(pg, zoneSel);
  if(!to) throw new Error('no drop zone '+zoneSel+' | sheet:'+JSON.stringify(await pg.evaluate(()=>({sheet:!!document.querySelector('.sim-sheet'), zones:[...document.querySelectorAll('[data-drop]')].map(z=>z.getAttribute('data-drop')), head:document.querySelector('.sim-sheet-h b')?.textContent}))));
  const from = await pg.evaluate(()=>({x:window.__dx||0,y:window.__dy||0}));
  const cur = await pg.evaluate(()=>{const e=document.querySelector('.sim-ghost')||null; return e?{x:0,y:0}:{x:0,y:0};});
  for(let i=1;i<=10;i++){ await pg.mouse.move(to.x+(i-10)*4, to.y+(i-10)*4); await wait(25); }
  await wait(150); await pg.mouse.up(); await wait(900);
}
const nums=(pg)=>pg.evaluate(()=>{const g=(s)=>document.querySelector(s)?.textContent.trim(); const v=(k)=>{const e=document.querySelector('.nm.'+k+' span'); return e?+e.textContent:null;};
  return {map:v('map'), hr:v('hr'), perf:+getComputedStyle(document.querySelector('.sim-perf')).opacity, pump:document.querySelector('.sim-pump')?.className, rate:document.querySelector('.sim-pump-rate span')?.textContent, go:document.querySelector('.sim-pump-go')?.textContent, log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim())};});

const vp={width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true};
const pg=await b.newPage(); await pg.setViewport(vp);
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,200)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await enter(pg);

// on a phone the cupboard is a drawer inside the bay: open it before reaching in
const openDrawer=()=>pg.evaluate(()=>{const e=document.querySelector('.sim-cabtab'); if(e && !e.getAttribute('aria-expanded').includes('true')) e.click();});
const closeDrawer=()=>pg.evaluate(()=>{const e=document.querySelector('.sim-cabtab'); if(e && e.getAttribute('aria-expanded').includes('true')) e.click();});
await openDrawer(); await wait(500);
// cannula and a bag, so the pump has access and a line to run into
await cat(pg,/Lines and access/); await wait(400);
await press(pg,/cannula/); await dropOn(pg,'[data-drop="hand"]');
await cat(pg,/Fluids/); await wait(400);
await press(pg,/crystalloid|sodium chloride|hartmann/i); await dropOn(pg,'[data-drop="hook"]');
console.log('READY', JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-toast')?.textContent)));

await cat(pg,/Vasopressors/); await wait(400);
await press(pg,/Noradrenaline/); await dropOn(pg,'[data-drop="pump"]');
console.log('LOADED', JSON.stringify(await nums(pg)));

await closeDrawer(); await wait(600);
const base = await nums(pg);
// 4x, and titrate up the way a nurse would when the starting rate is not holding the pressure
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4×'); b?.click();});
await wait(300);
await pg.evaluate(()=>document.querySelector('.sim-pump-go').click());
await wait(500);
for(let i=0;i<4;i++){ await pg.evaluate(()=>document.querySelector('[aria-label="Increase rate"]')?.click()); await wait(150); }
const up=[];
for(let i=0;i<6;i++){ await wait(4000); up.push(await nums(pg)); }
await pg.evaluate(()=>window.scrollTo(0,0)); await wait(400); await pg.screenshot({path:'/tmp/drug-on-360.png'});
// second frame: scrolled to the pump and the log, where the drug and its line live on a phone
await pg.evaluate(()=>{const e=document.querySelector('.sim-pump'); e?.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:'/tmp/drug-pump-360.png'});
const onLast = up[up.length-1];
await pg.evaluate(()=>document.querySelector('.sim-pump-go').click());
const down=[];
for(let i=0;i<3;i++){ await wait(4000); down.push(await nums(pg)); }
await pg.screenshot({path:'/tmp/drug-off-360.png'});
console.log('BASE', JSON.stringify({map:base.map,hr:base.hr,perf:base.perf}));
console.log('UP', JSON.stringify(up.map(x=>({map:x.map,hr:x.hr,perf:x.perf}))));
console.log('DOWN', JSON.stringify(down.map(x=>({map:x.map,perf:x.perf}))));
console.log('LOG', JSON.stringify(onLast.log));
await b.close(); srv.close();
