import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4234);

const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
let gulf=[];
for (const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));const it=d.items||d;for(const i of it) if(i.track==='gulf'&&i.item_type==='mcq') gulf.push(i.id);}
gulf=gulf.slice(0,200);

const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots15/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const log=(...a)=>console.log(...a);

async function seed(state){
  await pg.evaluate((s)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf'}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},state);
  await pg.goto('http://localhost:4234/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
}
const examState=(ids,patch={})=>({key:'qa-'+Date.now(),track:'gulf',title:'Full simulation',itemIds:ids,index:0,answers:{},flags:{},startedAt:Date.now(),deadline:Date.now()+120*60000,breakUsed:false,phase:'exam',part:0,...patch});
const label=()=>pg.evaluate(()=>document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' / '));
const clock=()=>pg.evaluate(()=>document.querySelector('.sn-hd-digits')?.innerText+' | '+document.querySelector('.sn-hd-clabel')?.innerText);

await pg.setViewport({width:1280,height:800});
await pg.goto('http://localhost:4234/#/home',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());

/* ---------- A. screenshots ---------- */
await seed(examState(gulf));
await pg.screenshot({path:out+'a-intro.png'});
await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(400);
await pg.screenshot({path:out+'b-question.png'});
log('A1 header:', await label(), '| clock:', await clock());

await pg.evaluate(()=>document.querySelectorAll('.sn-opt-box')[1]?.click()); await wait(150);
await pg.evaluate(()=>document.querySelector('.sn-flag')?.click()); await wait(150);
await pg.evaluate(()=>[...document.querySelectorAll('.sn-btn')].find(b=>/Next/.test(b.textContent))?.click()); await wait(250);
await pg.evaluate(()=>document.querySelectorAll('.sn-opt-box')[2]?.click()); await wait(250);
await pg.screenshot({path:out+'c-answered.png'});

await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(350);
await pg.screenshot({path:out+'d-section-review.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-circ')[1]?.click()); await wait(200);

await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(350);
await pg.screenshot({path:out+'e-confirm-section-1.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(350);
await pg.screenshot({path:out+'f-confirm-section-2.png'});
await pg.evaluate(()=>{const x=document.querySelectorAll('.sn-dlg-btn'); x[x.length-1]?.click();}); await wait(500);
await pg.screenshot({path:out+'g-break.png'});
log('A2 break header:', await label(), '| clock:', await clock());

await pg.evaluate(()=>[...document.querySelectorAll('.sn-btn')].find(b=>/Next/.test(b.textContent))?.click()); await wait(500);
await pg.screenshot({path:out+'h-block2.png'});
log('A3 after break:', await label(), '| clock:', await clock());

// mobile rendering of the same live screen
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(500);
await pg.screenshot({path:out+'l-mobile-question.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(400);
await pg.screenshot({path:out+'p-mobile-review.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-circ')[1]?.click()); await wait(200);
await pg.setViewport({width:1280,height:800}); await wait(400);

await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(350);
await pg.screenshot({path:out+'i-confirm-test-1.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(350);
await pg.screenshot({path:out+'j-confirm-test-2.png'});
await pg.evaluate(()=>{const x=document.querySelectorAll('.sn-dlg-btn'); x[x.length-1]?.click();}); await wait(500);
await pg.screenshot({path:out+'k-end.png'});
log('A4 end text:', (await pg.evaluate(()=>document.querySelector('.sn-end')?.innerText||'')).slice(0,80).replace(/\n/g,' | '));

/* ---------- B. full 200-item run ---------- */
await seed(examState(gulf));
await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(400);
const step=async()=>pg.evaluate(()=>{
  document.querySelectorAll('.sn-opt-box')[0]?.click();
  const next=[...document.querySelectorAll('.sn-btn')].find(b=>/Next/.test(b.textContent));
  if(next && !next.disabled) next.click();
  return {q: document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' / '), nextOff: !!next?.disabled};
});
let last={};
for(let i=0;i<100;i++){ last=await step(); await wait(12); }
log('B1 end of block 1:', last.q, '| Next disabled:', last.nextOff);
const railCount=await pg.evaluate(()=>document.querySelectorAll('.sn-rail-scroll .sn-q').length);
const railScroll=await pg.evaluate(()=>{const r=document.querySelector('.sn-rail-scroll');const cur=r?.querySelector('.sn-q.cur');return {scrollTop:Math.round(r?.scrollTop||0), curTop:Math.round(cur?.offsetTop||0)};});
log('B2 rail buttons:', railCount, '| scrollTop', railScroll.scrollTop, 'curTop', railScroll.curTop);
// finish section
await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(250);
await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(250);
const sec2=await pg.evaluate(()=>!!document.querySelectorAll('.sn-dlg-btn')[1]);
if(sec2) await pg.evaluate(()=>{const x=document.querySelectorAll('.sn-dlg-btn'); x[x.length-1]?.click();});
await wait(400);
log('B3 at break, header:', await label());
await pg.evaluate(()=>[...document.querySelectorAll('.sn-btn')].find(b=>/Next/.test(b.textContent))?.click()); await wait(400);
log('B4 block 2 starts:', await label(), '| clock:', await clock());
for(let i=0;i<100;i++){ last=await step(); await wait(12); }
log('B5 end of block 2:', last.q, '| Next disabled:', last.nextOff);
await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(250);
await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(250);
await pg.evaluate(()=>{const x=document.querySelectorAll('.sn-dlg-btn'); x[x.length-1]?.click();}); await wait(500);
log('B6 end screen:', (await pg.evaluate(()=>document.querySelector('.sn-end')?.innerText||'NONE')).slice(0,60).replace(/\n/g,' | '));
const saved=await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'null'));
log('B7 answered in state:', saved?Object.keys(saved.answers).length:'null');
await pg.screenshot({path:out+'m-full-run-end.png'});

/* ---------- C. timer expiry and break overrun ---------- */
await seed(examState(gulf,{deadline:Date.now()+2500}));
await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click());
await wait(4200);
const cState=await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'null'));
log('C1 after block-1 expiry: phase', cState?.phase, '| breakEndsAt set:', !!cState?.breakEndsAt);
await pg.screenshot({path:out+'n-expiry-break.png'});

const past=Date.now()-4000;
await seed(examState(gulf,{phase:'break',part:0,index:99,breakEndsAt:past,deadline:Date.now()+120*60000}));
await wait(2000);
const c2=await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'null'));
log('C2 overrun: phase', c2?.phase, 'part', c2?.part, '| block 2 left(s)', c2?Math.round((c2.deadline-Date.now())/1000):null, '| header:', await label(), '| clock:', await clock());
await pg.screenshot({path:out+'o-break-overrun-block2.png'});


await b.close(); srv.close(); console.log('done');
