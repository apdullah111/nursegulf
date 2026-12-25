import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
/* The heavy pass: a 360 px phone, a slow network, and a thumb. Everything here is measured
   rather than asserted, and every control is tapped with a touch event, not a mouse click. */
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4988;
let bytes=0;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);bytes+=buf.length;r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const errors=[]; pg.on('pageerror',e=>errors.push(String(e).slice(0,160)));
pg.on('console',m=>{ if(m.type()==='error') errors.push('console: '+m.text().slice(0,160)); });
const cdp=await pg.createCDPSession();
await cdp.send('Network.enable');
/* Slow 3G as Chrome's own preset defines it: 400 kbps down, 400 kbps up, 400 ms RTT */
await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:400*1024/8,uploadThroughput:400*1024/8});
await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
const t0=Date.now();
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:120000});
const tLoad=Date.now()-t0;
const paint=await pg.evaluate(()=>{
  const nav=performance.getEntriesByType('navigation')[0]||{};
  const paints=performance.getEntriesByType('paint').map(p=>({n:p.name,t:Math.round(p.startTime)}));
  return {domContentLoaded:Math.round(nav.domContentLoadedEventEnd||0), load:Math.round(nav.loadEventEnd||0),
    transferKB:Math.round((nav.transferSize||0)/1024), paints};
});
const tBegin=await pg.evaluate(async()=>{
  const t=performance.now();
  for(let i=0;i<600;i++){ if(document.querySelector('.sim-begin')) return Math.round(performance.now()); await new Promise(r=>setTimeout(r,50)); }
  return -1;
});
console.log('TIMING', JSON.stringify({gotoToLoadMs:tLoad, ...paint, simBeginReadyMs:tBegin, bytesServedKB:Math.round(bytes/1024)}));

/* every control, tapped with a thumb */
const find=(sel,text)=>pg.evaluateHandle((s,t)=>{
  const els=[...document.querySelectorAll(s)];
  const el = t ? els.find(x=>x.textContent.trim().startsWith(t)) : els[0];
  return el||null;
},sel,text);
const results=[];
async function tap(name, sel, text, waitMs=450){
  const h=await find(sel,text);
  const el=h.asElement();
  if(!el){ results.push({name, found:false}); return false; }
  const box=await el.boundingBox();
  if(!box){ results.push({name, found:true, visible:false}); return false; }
  const before=await pg.evaluate(()=>document.body.innerText.length + '|' + (document.querySelector('.sim-log')?.textContent||'').slice(-80));
  await pg.evaluate((e)=>e.scrollIntoView({block:'center'}), el);
  await wait(150);
  const b2=await el.boundingBox();
  let tapped=false, err=null;
  try { await el.tap(); tapped=true; } catch(e){ err=String(e).slice(0,80);
    try { await pg.evaluate((e)=>e.click(), el); tapped='fallback-click'; } catch(e2){} }
  await wait(waitMs);
  const after=await pg.evaluate(()=>document.body.innerText.length + '|' + (document.querySelector('.sim-log')?.textContent||'').slice(-80));
  results.push({name, found:true, tapped, err,
    x:Math.round(b2.x), w:Math.round(b2.width), h:Math.round(b2.height),
    inViewport: b2.x>=0 && (b2.x+b2.width)<=360 && b2.y>=0 && (b2.y+b2.height)<=800,
    changed: before!==after});
  return true;
}
await tap('begin','.sim-begin',null,1400);
await tap('guide open','.sim-guidebtn',null,700);
await tap('guide close','.sim-guidebtn',null,700);
await tap('call nadia','.sim-callbtn',null,700);
await tap('call close','.sim-call [aria-label*="End"], .sim-callbtn',null,700);
await tap('sound','.sim-soundbtn',null,500);
await tap('speed 4x','.sim-speed button','4',500);
await tap('silence','.sim-monctl .mc','Silence',500);
await tap('nibp','.sim-monctl .mc','NIBP',700);
await tap('map limit up','[aria-label="Raise the MAP limit"]',null,400);
await tap('map limit down','[aria-label="Lower the MAP limit"]',null,400);
await tap('spo2 limit down','[aria-label*="SpO"]',null,400);
await tap('category lines and access','.sim-cats button','Lines and access',600);
await tap('cannula to hand','.sim-items button','Peripheral cannula',800);
await tap('category fluids','.sim-cats button','Fluids',600);
await tap('bag to hook','.sim-items button','Balanced crystalloid',800);
await tap('category vasopressors','.sim-cats button','Vasopressors',600);
await tap('noradrenaline to pump','.sim-items button','Noradrenaline',900);
await tap('pump start','.sim-pump-go',null,700);
await tap('vent start','.sim-vent button','Start',700);
await tap('vent fio2 up','[aria-label="Raise FiO2"]',null,400);
await tap('vent peep up','[aria-label="Raise PEEP"]',null,400);
await tap('vent vt up','[aria-label="Raise tidal volume"]',null,400);
await tap('vent rate up','[aria-label="Raise rate"]',null,400);
await tap('vent mode ps','.sim-vent-seg button','Pressure support',600);
await tap('vent mode vc','.sim-vent-seg button','Volume control',600);
await tap('vent disconnect','.sim-vent-circuit',null,600);
await tap('vent reconnect','.sim-vent-circuit',null,600);
await tap('vent suction','.sim-vent-suction',null,600);
await tap('category sedation','.sim-cats button','Sedation',600);
const propofolBay=await pg.evaluate(()=>{
  const el=[...document.querySelectorAll('.sim-items button')].find(x=>/Propofol/.test(x.textContent));
  if(!el) return {found:false};
  const r=el.getBoundingClientRect();
  return {found:true, x:Math.round(r.x), w:Math.round(r.width), h:Math.round(r.height), inViewport:r.x>=0&&r.right<=360, text:el.textContent.trim().slice(0,60)};
});
console.log('PROPOFOL BAY', JSON.stringify(propofolBay));
await tap('propofol to pump','.sim-items button','Propofol',900);
await pg.screenshot({path:'/tmp/pass360-shelf.png'});
const overflow=await pg.evaluate(()=>({docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth, bodyOverflow:document.body.scrollWidth-document.body.clientWidth}));
console.log('OVERFLOW', JSON.stringify(overflow));
const failures=results.filter(r=>!r.found||!r.tapped||!r.inViewport||r.err);
console.log('RESULTS', JSON.stringify(results));
console.log('FAILURES', JSON.stringify(failures));
console.log('ERRORS', JSON.stringify(errors.slice(0,8)));
const state=await pg.evaluate(()=>({map:document.querySelector('.nm.map span')?.textContent, spo2:document.querySelector('.nm.spo2 span')?.textContent, peak:document.querySelector('.sim-vent-press')?.textContent, log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-5)}));
console.log('STATE', JSON.stringify(state));
await b.close(); srv.close();
