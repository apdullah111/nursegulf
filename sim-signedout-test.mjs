import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
/* Signed-out proof. This harness serves dist EXACTLY as it ships: no patch to ng-auth.js,
   no cookies, no account. Every control is pressed and the sim has to answer. */
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4995;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900,deviceScaleFactor:2});
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,180)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await wait(1500);

const signedOut = await pg.evaluate(()=>{
  const header=document.querySelector('header, .site-header, nav');
  const txt=(header?header.textContent:document.body.textContent)||'';
  return {signIn:/Sign in/i.test(txt), overlayOpen:!!document.querySelector('.ng-overlay[data-open]'), user:!!document.querySelector('.ng-auth-user')};
});
console.log('SIGNED-OUT', JSON.stringify(signedOut));

const results=[];
const press=async(name, fn)=>{
  try { const ok = await fn(); results.push([name, ok]); } catch(e) { results.push([name, 'ERR '+String(e).slice(0,60)]); }
  await wait(350);
};
const clickSel=(sel)=>pg.evaluate((s)=>{const e=document.querySelector(s); if(!e) return false; e.click(); return true;},sel);
const clickTextIn=(sel,txt)=>pg.evaluate((s,t)=>{const e=[...document.querySelectorAll(s)].find(x=>x.textContent.trim().indexOf(t)>=0); if(!e) return false; e.click(); return true;},sel,txt);
const clickLabel=(lab)=>pg.evaluate((l)=>{const e=document.querySelector('[aria-label="'+l+'"]'); if(!e) return false; e.click(); return true;},lab);

// the prebrief
await press('begin', ()=>clickSel('.sim-begin'));
await wait(1200);
const afterBegin = await pg.evaluate(()=>({bay:!!document.querySelector('.sim-bay-photo'), modal:!!document.querySelector('.sim-modal'), overlay:!!document.querySelector('.ng-overlay[data-open]')}));
console.log('AFTER-BEGIN', JSON.stringify(afterBegin));

await press('guide open', ()=>clickSel('.sim-guidebtn'));
await press('guide close', ()=>clickSel('.sim-guidebtn'));
await press('call nadia', ()=>clickSel('.sim-callbtn'));
await press('call close', ()=>clickLabel('End call'));
await press('sound', ()=>clickSel('.sim-soundbtn'));
await press('speed 4x', ()=>clickTextIn('.sim-speed button','4'));
await press('silence', ()=>clickTextIn('.sim-monctl .mc','Silence'));
await press('nibp', ()=>clickTextIn('.sim-monctl .mc','NIBP'));
await press('map limit up', ()=>clickLabel('Raise the MAP limit'));
await press('map limit down', ()=>clickLabel('Lower the MAP limit'));

// the cupboard: cannula, then a bag, then a drug - the real preconditions, signed out
async function dragTile(re, zoneSel){
  await pg.evaluate((r)=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent)); e&&e.scrollIntoView({block:'center'});}, re.source);
  await wait(300);
  const t=await pg.evaluate((r)=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent)); if(!e) return null; const b=e.getBoundingClientRect(); return {x:Math.round(b.x+b.width/2), y:Math.round(b.y+b.height/2)};}, re.source);
  if(!t) return false;
  await pg.mouse.move(t.x,t.y); await pg.mouse.down(); await wait(320);
  const z=await pg.evaluate((s)=>{const e=document.querySelector('[data-drop="'+s+'"]'); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2), y:Math.round(r.y+r.height/2)};}, zoneSel);
  if(!z){ await pg.mouse.up(); return false; }
  for(let i=1;i<=10;i++){ await pg.mouse.move(t.x+(z.x-t.x)*i/10, t.y+(z.y-t.y)*i/10); await wait(25); }
  await wait(150); await pg.mouse.up(); await wait(800);
  return true;
}
await press('category lines and access', ()=>clickTextIn('.sim-cats button','Lines and access'));
results.push(['cannula to hand', await dragTile(/cannula/, 'hand')]);
await press('category fluids', ()=>clickTextIn('.sim-cats button','Fluids'));
results.push(['bag to hook', await dragTile(/crystalloid|sodium chloride|hartmann/, 'hook')]);
await press('category vasopressors', ()=>clickTextIn('.sim-cats button','Vasopressors'));
results.push(['drug to pump', await dragTile(/Noradrenaline/, 'pump')]);
await press('pump start', ()=>clickSel('.sim-pump-go'));
await press('vent start', ()=>clickTextIn('.sim-vent button','Start'));
await press('vent fio2 up', ()=>clickLabel('Raise FiO2'));
await press('vent peep up', ()=>clickLabel('Raise PEEP'));
await press('vent vt up', ()=>clickLabel('Raise tidal volume'));
await press('vent rate up', ()=>clickLabel('Raise rate'));
await press('vent mode ps', ()=>clickTextIn('.sim-vent-seg button','Pressure support'));
await press('vent mode vc', ()=>clickTextIn('.sim-vent-seg button','Volume control'));
await press('vent disconnect', ()=>clickSel('.sim-vent-circuit'));
await press('vent reconnect', ()=>clickSel('.sim-vent-circuit'));
await press('vent suction', ()=>clickSel('.sim-vent-suction'));
await press('call close', ()=>clickLabel('End call'));
await wait(6000);
const state=await pg.evaluate(()=>({
  map:document.querySelector('.nm.map span')?.textContent,
  spo2:document.querySelector('.nm.spo2 span')?.textContent,
  hr:document.querySelector('.nm.hr span')?.textContent,
  peak:document.querySelector('.sim-vent-press')?.textContent,
  pump:document.querySelector('.sim-pump-name')?.textContent,
  alarms:[...document.querySelectorAll('.sim-alarm')].map(x=>x.textContent.trim()),
  log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-3),
  signIn:/Sign in/i.test((document.querySelector('header')||document.body).textContent||''),
  overlay:!!document.querySelector('.ng-overlay[data-open]'),
}));
console.log('STATE', JSON.stringify(state));
console.log('PRESSED', JSON.stringify(results));

await pg.evaluate(()=>window.scrollTo(0,0)); await wait(500);
await pg.screenshot({path:'/tmp/signedout-1280.png'});

// the way out, still signed out
await press('leave the bay', ()=>clickSel('.sim-leave'));
await wait(1200);
console.log('AFTER-LEAVE', JSON.stringify(await pg.evaluate(()=>({url:location.pathname}))));
await b.close(); srv.close();
