/* The arm I said I had not run: does the high-priority alarm fall silent when the pressure
   comes up, because the sound reads the alarm array the monitor names? */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4937);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.evaluateOnNewDocument(()=>{ window.__osc=[]; window.__gains=[]; const ACg=window.AudioContext||window.webkitAudioContext; const cg=ACg.prototype.createGain; ACg.prototype.createGain=function(){const n=cg.call(this); window.__gains.push(n); return n}; const AC=window.AudioContext||window.webkitAudioContext; const o=AC.prototype.createOscillator; AC.prototype.createOscillator=function(){const x=o.call(this);const s=x.start.bind(x);x.start=(w)=>{try{window.__osc.push({at:performance.now(),f:x.frequency.value})}catch{};return s(w)};return x}; });
await pg.goto('http://127.0.0.1:4937/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
const snd = await pg.evaluate(async()=>{const b=document.querySelector('.sim-soundbtn'); const a=b?b.textContent.trim():'none'; if(b) b.click(); await new Promise(r=>setTimeout(r,400)); const g=(window.__gains||[]).map(n=>n.gain.value); return a+' -> '+(b?b.textContent.trim():'none')+' gains '+JSON.stringify(g)});
console.log('SOUND BUTTON', snd);
const tapText = async (re, label) => { const h=await pg.evaluateHandle((src)=>{const rx=new RegExp(src,'i'); const el=[...document.querySelectorAll('button')].find(b=>rx.test(b.textContent||'')); if(el){el.scrollIntoView({block:'center'}); el.click(); return el.textContent.replace(/\s+/g,' ').trim().slice(0,40)} return null}, re.source); const v=await h.jsonValue(); console.log(' ', label, '->', v); return v; };
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
const giveOn = async (cat, name) => {
  await pg.evaluate((c)=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>new RegExp(c,'i').test(b.textContent)); if(t) t.click();}, cat);
  await wait(600);
  const ok = await pg.evaluate((n)=>{const cells=[...document.querySelectorAll('.sim-cell')]; const c=cells.find(x=>new RegExp(n,'i').test(x.textContent)); if(!c) return null; c.querySelector('.sim-give').click(); return c.querySelector('.sim-item b').textContent}, name);
  await wait(500);
  const dest = await pg.evaluate((n)=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>new RegExp(n,'i').test(x.textContent)); const d=c?c.querySelector('.sim-dest'):null; if(d){const t=d.textContent.trim(); d.click(); return t} return null}, name);
  console.log('  give', name, '->', ok, '->', dest);
  await wait(600);
};
await giveOn('Lines and access','cannula');
await giveOn('Fluids','sodium chloride|chloride|crystalloid|hartmann|ringer');
await giveOn('Vasopressors','Noradrenaline');
await (await pg.$('.sim-cabtab')).tap(); await wait(600);
const started = await pg.evaluate(()=>{const b=document.querySelector('.sim-pump-go'); if(b){const t=b.textContent.trim(); b.click(); return t} return null});
console.log('PUMP START ->', started, '| pump shows', await pg.evaluate(()=>document.querySelector('.sim-pump-name')?.textContent));
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4')));
if(sp.asElement()) await sp.asElement().tap();
const t0 = await pg.evaluate(()=>performance.now());
const series=[];
for(let i=0;i<26;i++){ series.push(await pg.evaluate(()=>{const a=document.querySelector('.sim-alarms'); const pill=a?a.querySelector('[class*=danger],[class*=warn],li,span'):null; const cls=pill?(pill.className||''):''; return {t:performance.now(), map:+document.querySelector('.nm.map span')?.textContent, al:(a?.textContent||'').slice(0,60), tone:/danger/.test(cls)?'danger':/warn/.test(cls)?'warn':'none'}})); await wait(1000); }
const tEnd = await pg.evaluate(()=>performance.now());
const osc = await pg.evaluate(()=>window.__osc);
const hi = osc.filter(o=>Math.abs(o.f-988)<1).map(o=>Math.round(o.at));
const cross = series.find(s=>s.map>=65);
console.log('MAP timeline', series.filter((s,i)=>i%5===0).map(s=>s.map).join(' '));
console.log('first MAP>=65 at', cross?Math.round(cross.t-t0):'never', 'ms into window');
if(cross){
  const ct=cross.t;
  const pre = hi.filter(t=>t>=t0 && t<ct), post = hi.filter(t=>t>ct+1000 && t<=tEnd);
  console.log('988 Hz tones before crossing:', pre.length, 'last at', pre.length?Math.round(pre[pre.length-1]-t0):'-', 'ms');
  console.log('988 Hz tones after  crossing:', post.length, 'first at', post.length?Math.round(post[0]-t0):'-', 'ms');
  console.log('gap last-before to first-after', pre.length&&post.length?Math.round(post[0]-pre[pre.length-1]):'-','ms');
}
let prevTone='start';
for(const s of series){ if(s.tone!==prevTone){ console.log('STATE', prevTone,'->',s.tone,'| MAP',s.map,'| wall',Math.round(s.t-t0),'ms into window'); prevTone=s.tone } }
const logLines = await pg.evaluate(()=>[...document.querySelectorAll('.sim-log li')].map(li=>li.textContent.replace(/\s+/g,' ').trim().slice(0,110)));
console.log('LOG', JSON.stringify(logLines,null,0));
console.log('ALARMS at end:', series[series.length-1].al);
console.log('988 total', hi.length, 'all beeps', osc.length);
const gainsEnd = await pg.evaluate(()=>({label:(document.querySelector('.sim-soundbtn')||{}).textContent, gains:(window.__gains||[]).map(n=>n.gain.value)}));
console.log('GAIN at end', JSON.stringify(gainsEnd));
process.exit(0);
