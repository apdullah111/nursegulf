/* The proof that the sound cannot disagree with the number: the harness records every
   oscillator the page starts, with the frequency it was given, and compares it with the
   heart rate and saturation the DOM was showing at that moment. Nothing is stubbed in the
   app; the AudioContext is instrumented from outside. */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4912);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.evaluateOnNewDocument(()=>{
  window.__osc = [];
  const AC = window.AudioContext || window.webkitAudioContext;
  const orig = AC.prototype.createOscillator;
  AC.prototype.createOscillator = function(){
    const o = orig.call(this);
    const st = o.start.bind(o);
    o.start = (w) => { try { window.__osc.push({at: performance.now(), f: o.frequency.value, type: o.type}); } catch {} return st(w); };
    return o;
  };
  window.__ctxState = () => 'n/a';
});
await pg.goto('http://127.0.0.1:4912/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin');
await (await pg.$('.sim-begin')).tap(); await wait(900);
/* sound is on from the Begin gesture? the header toggle is the control */
const on = await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Sound/i.test(x.textContent)); if(b){b.click(); return b.textContent.trim()} return null});
console.log('SOUND TOGGLE ->', on);
await wait(1200);
const samples=[];
const t0=Date.now();
for(let i=0;i<14;i++){
  const v=await pg.evaluate(()=>({hr:+document.querySelector('.nm.hr span')?.textContent, spo2:+document.querySelector('.nm.spo2 span')?.textContent, n:(window.__osc||[]).length}));
  samples.push({t:+((Date.now()-t0)/1000).toFixed(1), ...v});
  await wait(800);
}
const osc = await pg.evaluate(()=>window.__osc||[]);
const hrFirst=samples[0].hr, hrLast=samples[samples.length-1].hr;
const span=(samples[samples.length-1].t-samples[0].t);
const tones = osc.filter(o=>o.type==='sine' && o.f>300 && Math.abs(o.f-988)>1 && Math.abs(o.f-660)>1 && Math.abs(o.f-180)>1);
const intervals = tones.slice(1).map((o,i)=>+(o.at-tones[i].at).toFixed(0));
const meanInterval = intervals.length ? Math.round(intervals.reduce((a,b)=>a+b,0)/intervals.length) : null;
console.log('HR first/last', hrFirst, hrLast, 'beeps', tones.length, 'over', span+'s', 'mean interval ms', meanInterval, 'expected at last HR', Math.round(60000/hrLast));
console.log('pitch', tones.length? Math.round(tones[tones.length-1].f):null, 'at SpO2', samples[samples.length-1].spo2);
const exp = (s)=>{const lo=390,hi=930;const r=Math.pow(hi/lo,1/30);return Math.round(lo*Math.pow(r,Math.max(70,Math.min(100,s))-70));};
console.log('pitch expected', exp(samples[samples.length-1].spo2));
console.log('interval trend', JSON.stringify(intervals.slice(-8)));
/* and now make the number move through the learner's own control: 4x, and the beep has to
   follow the heart rate the monitor is showing, not a timer */
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4')));
if(sp.asElement()) await sp.asElement().tap();
const mark = await pg.evaluate(()=>window.__osc.length);
const t1=Date.now(); const hrv=[];
for(let i=0;i<8;i++){ hrv.push(await pg.evaluate(()=>+document.querySelector('.nm.hr span')?.textContent)); await wait(700); }
const osc2 = await pg.evaluate(()=>window.__osc||[]);
const t2 = osc2.filter(o=>o.type==='sine' && o.f>300 && Math.abs(o.f-988)>1 && Math.abs(o.f-660)>1 && Math.abs(o.f-180)>1).slice(-10);
const iv2 = t2.slice(1).map((o,i)=>Math.round(o.at-t2[i].at));
console.log('AT 4x: HR', hrv[0], '->', hrv[hrv.length-1], 'beep intervals', JSON.stringify(iv2), 'expected at last HR', Math.round(60000/hrv[hrv.length-1]));
await b.close(); srv.close();
