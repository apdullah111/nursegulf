import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=Number(process.env.PORT||4983);
const ROOT=process.env.ROOT||'/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const cdp=await pg.target().createCDPSession();
const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,radiusX:6,radiusY:6,force:1}]});
const log=async()=>pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent));
const toast=async()=>pg.evaluate(()=>document.querySelector('.sim-toast')?.textContent||null);
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'networkidle2',timeout:60000});
await wait(1200);
await pg.evaluate(()=>{const m=document.querySelector('.sim-modal'); const b=m&&m.querySelector('button'); if(b) b.click();});
await wait(700);
await pg.evaluate(()=>{const s=Array.from(document.querySelectorAll('button')).find(x=>x.textContent.trim()==='Start'); if(s) s.click();});
await wait(1200);
await pg.evaluate(()=>{const t=document.querySelector('.sim-cabtab'); if(t && t.getAttribute('aria-expanded')!=='true') t.click();});
await wait(500);
const cat=async(re)=>pg.evaluate((r)=>{const f=Array.from(document.querySelectorAll('.sim-cats button')).find(x=>new RegExp(r).test(x.textContent.trim())); if(f) f.click(); return !!f;},re.source);
const dragTo=async(itemRe,zoneKey)=>{
  await pg.evaluate((r)=>{const it=Array.from(document.querySelectorAll('.sim-item')).find(x=>new RegExp(r,'i').test(x.textContent)); if(it) it.scrollIntoView({block:'center'});},itemRe.source);
  await wait(300);
  const g=await pg.evaluate((r)=>{const it=Array.from(document.querySelectorAll('.sim-item')).find(x=>new RegExp(r,'i').test(x.textContent)); const gr=it?.querySelector('.sim-grip'); if(!gr) return null; const b=gr.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2,name:it.textContent.trim().slice(0,30)};},itemRe.source);
  if(!g) return {err:'no item/grip'};
  await touch('touchStart',g.x,g.y); await wait(450);
  const z=await pg.evaluate((k)=>{const el=document.querySelector('[data-drop="'+k+'"]'); if(!el) return null; const b=el.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2};},zoneKey);
  if(!z) { await touch('touchEnd',g.x,g.y); return {err:'no zone '+zoneKey, name:g.name}; }
  for(let i=1;i<=8;i++){ await touch('touchMove', g.x+(z.x-g.x)*i/8, g.y+(z.y-g.y)*i/8); await wait(40); }
  await wait(150); await touch('touchEnd',z.x,z.y); await wait(700);
  return {name:g.name, toast:await toast(), log:(await log()).slice(-2)};
};
// 1 cannula -> hand
await cat(/Lines and access/); await wait(400);
console.log('CANNULA', JSON.stringify(await dragTo(/cannula/,'hand')));
// 1b hang a bag: list the zones a fluid offers, then drop it there
await cat(/Fluids/); await wait(400);
const g2=await pg.evaluate(()=>{const it=Array.from(document.querySelectorAll('.sim-item')).find(x=>/crystalloid/i.test(x.textContent)); const gr=it?.querySelector('.sim-grip'); if(!gr) return null; const b=gr.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2};});
if(g2){ await touch('touchStart',g2.x,g2.y); await wait(450);
  console.log('FLUID-ZONES', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('[data-drop]')).map(z=>z.getAttribute('data-drop')+'|'+z.textContent.trim().slice(0,26)))));
  await touch('touchEnd',g2.x,g2.y); await wait(300);
}
// 2 vasopressor -> pumpA
await cat(/Vasopressors/); await wait(400);
const itemsA=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-item')).map(x=>x.textContent.trim().slice(0,26)));
console.log('VASO', JSON.stringify(itemsA));
console.log('PUMPA', JSON.stringify(await dragTo(/noradren/i,'pumpA')));
await cat(/Sedation and analgesia/); await wait(400);
console.log('SED', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-item')).map(x=>x.textContent.trim().slice(0,26)))));
console.log('PUMPB', JSON.stringify(await dragTo(/propofol/i,'pumpB')));
console.log('PANELS', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump')).map(x=>({t:x.textContent.trim().slice(0,90)})))));
console.log('SRC', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump a[href]')).map(a=>({t:a.textContent.trim().slice(0,28),h:a.getAttribute('href')})))));
console.log('DOCK', JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump,.sim-pump-ch,.sim-pump-name,.sim-src,a[href]')).slice(0,14).map(x=>({c:String(x.className).slice(0,26),t:x.textContent.trim().slice(0,40),h:x.getAttribute&&x.getAttribute('href')})))));
await b.close(); srv.close();
