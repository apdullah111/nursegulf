/* Two checks in one run:
   1. the arrest and what the debrief says about it. Reached by running the page's own animation
      clock faster in THIS HARNESS only - no change to shipped code - because the natural arrest
      is 123 s of wall clock at 4x and a call ends at 120. The model still integrates the same
      sim seconds; the arrest time itself is the engine harness's measured 492 s.
   2. the cannula hub on the patient, in its gauge colour. */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4904);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});

// ---- 1. arrest + debrief
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.evaluateOnNewDocument(()=>{ const raf=window.requestAnimationFrame.bind(window); const ACC=14; window.requestAnimationFrame=(cb)=>raf((t)=>cb(t*ACC)); });
await pg.goto('http://127.0.0.1:4904/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(800);
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4')));
if(sp.asElement()) await sp.asElement().tap();
let vf=null; const t0=Date.now();
for(let i=0;i<50;i++){
  const v=await pg.evaluate(()=>({map:document.querySelector('.nm.map span')?.textContent, hr:document.querySelector('.nm.hr span')?.textContent}));
  if(v.hr==='—'||v.map==='0'){ vf={wall:+((Date.now()-t0)/1000).toFixed(1), ...v}; break; }
  if(i%6===0) console.log('  t',+((Date.now()-t0)/1000).toFixed(0),JSON.stringify(v));
  await wait(900);
}
console.log('ARREST', JSON.stringify(vf));
if(vf){
  await pg.screenshot({path:'/tmp/arrest-360.png'});
  const db=await pg.evaluateHandle(()=>[...document.querySelectorAll('button')].find(b=>/Debrief/i.test(b.textContent)));
  if(db.asElement()){ await db.asElement().tap(); await wait(800);
    const txt=await pg.evaluate(()=>({lead:document.querySelector('.sim-lead')?.textContent.replace(/\s+/g,' ').trim(), contracts:[...document.querySelectorAll('.sim-contract')].map(x=>x.textContent.replace(/\s+/g,' ').trim())}));
    console.log('DEBRIEF', JSON.stringify(txt,null,1).slice(0,1500));
    await pg.screenshot({path:'/tmp/debrief-360.png'});
  } else console.log('NO DEBRIEF BUTTON');
}
await pg.close();

// ---- 2. the cannula hub on the patient
const p2=await b.newPage(); await p2.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await p2.goto('http://127.0.0.1:4904/nursegulf/sim/',{waitUntil:'load'});
await p2.waitForSelector('.sim-begin'); await (await p2.$('.sim-begin')).tap(); await wait(900);
const clickText=async(pg,re,label)=>{const h=await pg.evaluateHandle((src)=>{const rx=new RegExp(src,'i');const els=[...document.querySelectorAll('button,[role=button],.sim-item,.sim-tab,li')];const el=els.find(e=>rx.test(e.textContent||''));if(el){el.scrollIntoView({block:'center'});el.click();return el.textContent.replace(/\s+/g,' ').trim().slice(0,60)}return null},re.source);const v=await h.jsonValue();console.log('  click',label,'->',v);return v;};
await clickText(p2,/cupboard/,'cupboard'); await wait(700);
await clickText(p2,/cannula/i,'cannula item'); await wait(700);
await clickText(p2,/back of the hand/i,'site'); await wait(900);
await clickText(p2,/close|done|back to the patient/i,'close'); await wait(900);
const hub=await p2.evaluate(()=>{const g=document.querySelector('.sim-hub');const r=g?.querySelector('.sim-hub-in rect');const cs=r?getComputedStyle(r):null;const bb=r?r.getBoundingClientRect():null;return {hubClass:g?.getAttribute('class'), fill:cs?.fill, w:bb&&+bb.width.toFixed(1), h:bb&&+bb.height.toFixed(1), tape:!!g?.querySelector('.sim-hub-tape')}});
console.log('HUB', JSON.stringify(hub));
await p2.screenshot({path:'/tmp/bay-hub-360.png'});
await b.close(); srv.close();
