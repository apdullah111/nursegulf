import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4973);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.evaluateOnNewDocument(()=>{ window.__osc=[]; const AC=window.AudioContext||window.webkitAudioContext; const o=AC.prototype.createOscillator; AC.prototype.createOscillator=function(){const x=o.call(this);const s=x.start.bind(x);x.start=(w)=>{try{window.__osc.push({at:performance.now(),f:x.frequency.value})}catch{};return s(w)};return x}; });
await pg.goto('http://127.0.0.1:4973/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(700);
console.log('SOUND', await pg.evaluate(()=>{const b=document.querySelector('.sim-soundbtn'); if(b)b.click(); return b?b.textContent.trim():'none'}));
const cabOpen = async()=>{ const open=await pg.evaluate(()=>document.querySelector('.sim-drawer')?.className||''); if(!/open|show/.test(open)) await (await pg.$('.sim-cabtab')).tap(); await wait(650); };
await cabOpen();
const cell = async(name)=>pg.evaluateHandle((n)=>[...document.querySelectorAll('.sim-cell')].find(x=>new RegExp(n,'i').test(x.textContent))||null,name);
const tapIn = async (name,sel)=>{ const c=await cell(name); const el=c.asElement(); if(!el){console.log('  NO CELL',name);return null} const h=await el.$(sel); if(!h){console.log('  NO',sel,'in',name);return null} const t=await h.evaluate(e=>e.textContent.replace(/\s+/g,' ').trim().slice(0,30)); await h.tap(); await wait(450); return t; };
const giveOn = async(cat,name,destRe)=>{ await pg.evaluate((c)=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>new RegExp(c,'i').test(b.textContent)); if(t)t.click()},cat); await wait(500); const g=await tapIn(name,'.sim-give'); await wait(700);
  const d = await pg.evaluate((a)=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>new RegExp(a.n,'i').test(x.textContent)); if(!c) return 'no cell'; const btns=[...c.querySelectorAll('.sim-dest')]; const b=btns.find(x=>new RegExp(a.d,'i').test(x.textContent)); if(!b) return 'dests:'+btns.map(x=>x.textContent.trim()).join('|'); const t=b.textContent.trim(); b.click(); return t}, {n:name,d:destRe||'.'});
  await wait(700); const said=await pg.evaluate(()=>{const l=[...document.querySelectorAll('.sim-say,.sim-log li')]; return l.length?l[l.length-1].textContent.replace(/\s+/g,' ').trim().slice(0,90):'(no say)'}); console.log('  give',name,'|',g,'->',d,'|',said); };
await giveOn('Lines and access','cannula','20 G');
await giveOn('Fluids','crystalloid|chloride|hartmann|ringer','hook'); await wait(1400); // the giving set arrives 700 ms after the bag; without it the pump refuses the load
await giveOn('Vasopressors','Noradrenaline','Channel A');
const loaded = await pg.evaluate(()=>({nameA:document.querySelectorAll('.sim-pump-name')[0]?.textContent, rate:document.querySelectorAll('.sim-pump-rate')[0]?.textContent.replace(/\s+/g,' ').trim(), go:document.querySelectorAll('.sim-pump-go')[0]?.textContent}));
console.log('PUMP STATE after load', JSON.stringify(loaded));
if(loaded.go){ const go=await pg.$('.sim-pump-go'); await go.tap(); await wait(600); }
console.log('PUMP STATE after start', JSON.stringify(await pg.evaluate(()=>({nameA:document.querySelectorAll('.sim-pump-name')[0]?.textContent, led:!!document.querySelector('.sim-pump-led.on'), go:document.querySelectorAll('.sim-pump-go')[0]?.textContent, rate:document.querySelectorAll('.sim-pump-rate')[0]?.textContent.replace(/\s+/g,' ').trim()}))));
await cabOpen();
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4'))); if(sp.asElement()) await sp.asElement().tap();
const sample=()=>pg.evaluate(()=>{const a=document.querySelector('.sim-alarms'); const pill=a?.querySelector('[class*=danger],[class*=warn],li,span'); const cls=pill?pill.className:''; return {map:+document.querySelector('.nm.map span')?.textContent, hr:+document.querySelector('.nm.hr span')?.textContent, tone:/danger/.test(cls)?'danger':/warn/.test(cls)?'warn':'none'}});
const t0=Date.now(); const rise=[];
for(let i=0;i<20;i++){ const s=await sample(); s.ms=Date.now()-t0; rise.push(s); if(s.map>=63) break; await wait(1000); }
console.log('RISE', rise.map(s=>s.map+'/'+s.hr).join(' '));
const cross=rise.find(s=>s.map>=63);
console.log('crossed 63 at', cross?cross.ms+'ms':'never', '| start', rise[0].map+'/'+rise[0].hr);
const o0=await pg.evaluate(()=>window.__osc.length); const t1=Date.now(); const hold=[];
for(let i=0;i<20;i++){ const s=await sample(); s.ms=Date.now()-t1; hold.push(s); await wait(1000); }
const o1=await pg.evaluate(()=>window.__osc.length);
const tones=hold.map(s=>s.tone); let flips=0; for(let i=1;i<tones.length;i++) if(tones[i]!==tones[i-1]) flips++;
const maps=hold.map(s=>s.map);
console.log('HOLD', maps.join(' '), '| min', Math.min(...maps), 'max', Math.max(...maps), '| tones', tones.join(','), '| flips', flips, '| beeps', o1-o0);
await cabOpen(); await wait(400); await pg.screenshot({path:'/tmp/a1-pump.png'});
await b.close(); srv.close(); process.exit(0);
