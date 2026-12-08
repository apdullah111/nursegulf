import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5093);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5093/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1300);
const logTail=()=>pg.evaluate(()=>[...document.querySelectorAll('.l')].slice(-3).map(e=>e.textContent.replace(/\s+/g,' ').trim()));
const open=async()=>{ if(!(await pg.evaluate(()=>document.querySelector('.sim-shelf').classList.contains('open')))){ await (await pg.$('.sim-cabtab')).tap(); await wait(650);} };
const close=async()=>{ if(await pg.evaluate(()=>document.querySelector('.sim-shelf').classList.contains('open'))){ await (await pg.$('.sim-cabtab')).tap(); await wait(550);} };
const search=async(q)=>{ await pg.evaluate((q)=>{const i=document.querySelector('input[aria-label="Search the cupboard"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,q); i.dispatchEvent(new Event('input',{bubbles:true}))},q); await wait(550); };
const act=async(re)=>{ const ok=await pg.evaluate((re)=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>new RegExp(re,'i').test(x.textContent)); if(!c) return 'nocell'; const b=c.querySelector('.sim-give'); if(!b) return 'nobtn'; b.click(); return 'ok'},re.source); await wait(750); return ok; };
const dest=async(re)=>{ const r=await pg.evaluate((re)=>{const cells=[...document.querySelectorAll('.sim-cell')]; const c=cells.find(x=>x.querySelector('.sim-dests')); if(!c) return {err:'nodests', cells:cells.length}; const b=[...c.querySelectorAll('.sim-dests button')].find(x=>new RegExp(re,'i').test(x.textContent)); if(!b) return {err:'nodest', have:[...c.querySelectorAll('.sim-dests button')].map(x=>x.textContent.trim())}; b.click(); return {ok:b.textContent.trim()}},re.source); await wait(900); return r; };
const seen=async(label,needs)=>{ const r=await pg.evaluate((needs)=>{const o={}; for(const n of needs){const el=document.querySelector(n.sel); if(!el){o[n.name]='absent';continue;} const q=el.getBoundingClientRect(); const inView=q.height>0&&q.bottom>0&&q.top<innerHeight; const x=Math.min(Math.max(q.left+q.width/2,1),innerWidth-1), y=Math.min(Math.max(q.top+q.height/2,1),innerHeight-1); const at=document.elementFromPoint(x,y); o[n.name]=!inView?'offscreen':((at===el||el.contains(at))?'visible':'covered');} return o},needs); console.log('STEP',label,JSON.stringify(r)); return r; };
const MON={name:'monitor',sel:'.sim-mon'}, AL={name:'alarmRow',sel:'.sim-alarms'}, DV={name:'drawerVitals',sel:'.sim-cab-vitals'}, PUMP={name:'pumpA',sel:'.sim-pump'};

await seen('1 handover',[MON,AL]);
await open(); await seen('2 drawer open, pressure readable',[MON,DV,AL]);
// access first
await search('cannula'); console.log('ACT',await act(/Peripheral cannula/)); console.log('DEST',JSON.stringify(await dest(/back of the hand/)));
console.log('LOG',JSON.stringify(await logTail()));
await seen('3 cannula sited, drawer open',[DV,MON]);
// fluid
await search(''); await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Fluids/i.test(x.textContent.trim())).click()}); await wait(500);
console.log('ACT',await act(/crystalloid/)); console.log('DEST',JSON.stringify(await dest(/hook/i)));
console.log('LOG',JSON.stringify(await logTail()));
await close(); await wait(400); await seen('4 drawer closed to watch the fluid run',[MON,AL]);
await open();
// drug
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Vasopressors/i.test(x.textContent.trim())).click()}); await wait(500);
console.log('ACT',await act(/Noradrenaline/)); console.log('DEST',JSON.stringify(await dest(/Channel A/)));
console.log('LOG',JSON.stringify(await logTail()));
await seen('5 drug loaded, drawer open',[DV,AL,PUMP]);
await close(); await seen('5b drawer closed',[MON,PUMP]);
await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='4×')?.click()}); await wait(1200);
const v0=await pg.evaluate(()=>document.querySelector('.sim-cab-vitals').textContent.replace(/\s+/g,' ').trim());
await wait(14000);
const v1=await pg.evaluate(()=>document.querySelector('.sim-cab-vitals').textContent.replace(/\s+/g,' ').trim());
await seen('6 after 14 s at 4x',[MON,AL,PUMP]);
console.log('VITALS',JSON.stringify({v0,v1}));
await pg.screenshot({path:'/tmp/e2e2-run.png'});
await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(x=>/Debrief this run/i.test(x.textContent))?.click()}); await wait(1200);
const d=await pg.evaluate(()=>{const t=document.body.innerText; const m=t.match(/What you did[\s\S]{0,300}/); return m?m[0].replace(/\n+/g,' / ').slice(0,280):'NO DEBRIEF'});
console.log('DEBRIEF',JSON.stringify(d));
await pg.screenshot({path:'/tmp/e2e2-debrief.png'});
await b.close(); srv.close(); process.exit(0);
