/* The cupboard at 360, with a thumb: does the drawer open, do the tabs switch the list,
   and does a touch drag carry an item to where it goes. Nothing here is a mouse. */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR = process.argv[2] || 'dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4966);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4966/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin');
const begin=await pg.$('.sim-begin'); await begin.tap(); await wait(1400);

const shelf=()=>pg.evaluate(()=>{
  const cab=document.querySelector('.sim-cabtab');
  const items=[...document.querySelectorAll('.sim-items .sim-item:not(.empty)')].map(b=>b.textContent.trim().slice(0,26));
  const on=[...document.querySelectorAll('.sim-cats button.on')].map(b=>b.textContent.trim());
  return {open:cab?.getAttribute('aria-expanded'), cabH:cab?Math.round(cab.getBoundingClientRect().height):0,
    shelfH:Math.round(document.querySelector('.sim-shelf').getBoundingClientRect().height),
    cat:on[0]||null, items};
});
const toast=()=>pg.evaluate(()=>document.querySelector('.sim-toast')?.textContent?.trim()||'');
const logTail=()=>pg.evaluate(()=>[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-2).join(' | '));

console.log('CLOSED', JSON.stringify(await shelf()));
await pg.screenshot({path:'/tmp/shelf-closed-360.png'});
const cab=await pg.$('.sim-cabtab'); await cab.tap(); await wait(500);
console.log('AFTER CABTAB TAP', JSON.stringify(await shelf()));
await pg.screenshot({path:'/tmp/shelf-open-360.png'});

async function cat(name){
  const h=await pg.evaluateHandle((t)=>[...document.querySelectorAll('.sim-cats button')].find(b=>b.textContent.trim().startsWith(t)),name);
  const el=h.asElement(); if(!el){console.log('NO CAT',name);return false;}
  await el.tap(); await wait(450);
  const s=await shelf(); console.log('CAT', name, '=>', JSON.stringify({cat:s.cat, items:s.items}));
  return true;
}
async function dragItem(prefix, zoneKey){
  const h=await pg.evaluateHandle((t)=>{const b=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>x.textContent.trim().startsWith(t)); if(!b)return null; b.scrollIntoView({block:'center'}); return b.querySelector('.sim-grip');},prefix);
  const el=h.asElement(); if(!el){console.log('NO ITEM',prefix);return false;}
  await wait(250);
  const box=await el.boundingBox(); if(!box){console.log('NO BOX',prefix);return false;}
  const x1=box.x+box.width/2, y1=box.y+box.height/2;
  await pg.touchscreen.touchStart(x1,y1);
  await wait(250);
  const z=await pg.evaluate((k)=>{const d=document.querySelector('[data-drop="'+k+'"]'); if(!d)return null; const r=d.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,h:Math.round(r.height),w:Math.round(r.width),label:d.textContent.trim().slice(0,40)};},zoneKey);
  if(!z){console.log('NO ZONE',zoneKey,'for',prefix); await pg.touchscreen.touchEnd(); return false;}
  for(let i=1;i<=8;i++){ await pg.touchscreen.touchMove(x1+(z.x-x1)*i/8, y1+(z.y-y1)*i/8); await wait(40); }
  await wait(150);
  await pg.screenshot({path:'/tmp/drag-'+zoneKey+'-360.png'});
  await pg.touchscreen.touchEnd();
  await wait(700);
  console.log('DRAG', prefix, '->', zoneKey, JSON.stringify({zone:z, toast:await toast(), log:await logTail()}));
  return true;
}
await cat('Lines and access');
await dragItem('Peripheral cannula','hand');
await cat('Fluids');
await dragItem('Balanced crystalloid','hook');
await cat('Vasopressors');
await dragItem('Noradrenaline','pumpA');
await cat('Sedation');
await dragItem('Propofol','pumpB');
const pump=await pg.evaluate(()=>[...document.querySelectorAll('.sim-pump')].map(p=>({
  name:p.querySelector('.sim-pump-name')?.textContent, cls:p.className,
  src:p.querySelector('.sim-pump-src')?.textContent||null, text:p.textContent.trim().slice(0,70),
  w:Math.round(p.getBoundingClientRect().width), h:Math.round(p.getBoundingClientRect().height)})));
console.log('PUMP', JSON.stringify(pump));
await cat('Vasopressors');
await dragItem('Adrenaline','pumpA');
const after=await pg.evaluate(()=>[...document.querySelectorAll('.sim-pump')].map(p=>({name:p.querySelector('.sim-pump-name')?.textContent, cls:p.className, rate:p.querySelector('.sim-pump-rate span')?.textContent})));
console.log('AFTER REFUSAL', JSON.stringify(after));
/* the way off: the × on channel A, then the channel takes a different drug */
const offs=await pg.$$('.sim-pump-off');
console.log('OFF BUTTONS', offs.length);
await offs[0].tap(); await wait(500);
console.log('AFTER UNLOAD', JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.sim-pump')].map(p=>({name:p.querySelector('.sim-pump-name')?.textContent, rate:p.querySelector('.sim-pump-rate span')?.textContent||null})))), JSON.stringify(await toast()));
await dragItem('Adrenaline','pumpA');
await pg.screenshot({path:'/tmp/shelf-after-drags-360.png'});
const overflow=await pg.evaluate(()=>({doc:document.documentElement.scrollWidth-document.documentElement.clientWidth, body:document.body.scrollWidth-document.body.clientWidth}));
console.log('OVERFLOW', JSON.stringify(overflow));
await b.close(); srv.close();
