import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5094);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5094/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1400);
const drawerOpen=()=>pg.evaluate(()=>document.querySelector('.sim-shelf')?.classList.contains('open'));
const seen=async(label,needs)=>{
  const r=await pg.evaluate((needs)=>{
    const out={};
    for(const n of needs){
      const el=document.querySelector(n.sel);
      if(!el){out[n.name]='absent'; continue;}
      const q=el.getBoundingClientRect();
      const inView=q.height>0&&q.bottom>0&&q.top<innerHeight;
      const x=Math.min(Math.max(q.left+q.width/2,1),innerWidth-1), y=Math.min(Math.max(q.top+q.height/2,1),innerHeight-1);
      const at=document.elementFromPoint(x,y);
      const hit=!!at&&(at===el||el.contains(at));
      out[n.name]=!inView?'offscreen':(hit?'visible':'covered');
    }
    return out;
  },needs);
  console.log('STEP',label,JSON.stringify(r));
  return r;
};
const openDrawer=async()=>{ if(!(await drawerOpen())){ await (await pg.$('.sim-cabtab')).tap(); await wait(700);} };
const closeDrawer=async()=>{ if(await drawerOpen()){ await (await pg.$('.sim-cabtab')).tap(); await wait(600);} };
const needMon={name:'monitor',sel:'.sim-mon'}, needAlarms={name:'alarmRow',sel:'.sim-alarms'}, needDrawerVitals={name:'drawerVitals',sel:'.sim-cab-vitals'};
const needBag={name:'bagOnHook',sel:'[data-drop="hook"]'}, needHand={name:'hand',sel:'[data-drop="hand"]'}, needPump={name:'pumpA',sel:'.sim-pump'};

await seen('1 handover, drawer closed',[needMon,needAlarms]);
await openDrawer();
await seen('2 drawer open, reading pressure',[needMon,needDrawerVitals,needAlarms]);
// fluid
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Fluids/i.test(x.textContent.trim())).click()}); await wait(500);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/crystalloid/i.test(x.textContent)); c.querySelector('.sim-give').click()}); await wait(700);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/crystalloid/i.test(x.textContent)); [...c.querySelectorAll('.sim-dests button')].find(b=>/hook/i.test(b.textContent)).click()}); await wait(900);
await seen('3 fluid hung, drawer still open',[needBag,needDrawerVitals,needMon]);
await closeDrawer();
await seen('3b after closing to check the bag',[needBag,needMon]);
// cannula
await openDrawer();
await pg.evaluate(()=>{const i=document.querySelector('input[aria-label="Search the cupboard"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,'cannula'); i.dispatchEvent(new Event('input',{bubbles:true}))}); await wait(600);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Peripheral cannula/i.test(x.textContent)); c.querySelector('.sim-give').click()}); await wait(900);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Peripheral cannula/i.test(x.textContent)); [...c.querySelectorAll('.sim-dests button')].find(b=>/back of the hand/i.test(b.textContent)).click()}); await wait(900);
await seen('4 cannula sited, drawer open',[needHand,needDrawerVitals]);
await closeDrawer(); await seen('4b drawer closed to see the hand',[needHand,needMon]);
// drug
await openDrawer();
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Vasopressors/i.test(x.textContent.trim())).click()}); await wait(500);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); c.querySelector('.sim-give').click()}); await wait(900);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); [...c.querySelectorAll('.sim-dests button')].find(b=>/Channel A/i.test(b.textContent)).click()}); await wait(900);
await seen('5 noradrenaline to channel A, drawer open',[needPump,needDrawerVitals,needAlarms]);
await closeDrawer(); await seen('5b drawer closed, watching the pump and monitor',[needPump,needMon]);
// run 20 s at 4x
await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='4×')?.click()}); await wait(1500);
const t0=await pg.evaluate(()=>document.querySelector('.sim-cab-vitals')?.textContent.replace(/\s+/g,' ').trim());
await wait(18000);
const t1=await pg.evaluate(()=>document.querySelector('.sim-cab-vitals')?.textContent.replace(/\s+/g,' ').trim());
await seen('6 after 20 s at 4x',[needMon,needAlarms,needPump]);
console.log('MAP RUN', JSON.stringify({before:t0,after:t1}));
await pg.screenshot({path:'/tmp/e2e-run.png'});
// debrief
const deb=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Debrief this run/i.test(x.textContent)); if(!b) return null; const r=b.getBoundingClientRect(); return {inView:r.top>=0&&r.bottom<=innerHeight, top:Math.round(r.top)}});
console.log('DEBRIEF BUTTON',JSON.stringify(deb));
await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(x=>/Debrief this run/i.test(x.textContent))?.click()}); await wait(1200);
const d=await pg.evaluate(()=>{const t=document.body.innerText; return {open:/What you did/i.test(t), lines:(t.match(/What you did[\s\S]{0,240}/)||[''])[0].replace(/\n+/g,' / ').slice(0,220)}});
console.log('DEBRIEF',JSON.stringify(d));
await pg.screenshot({path:'/tmp/e2e-debrief.png'});
await b.close(); srv.close(); process.exit(0);
