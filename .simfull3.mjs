import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4989; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const cdp=await pg.target().createCDPSession();
const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,radiusX:6,radiusY:6,force:1}]});
const out={};
const cat=async(r)=>pg.evaluate((rr)=>{const f=Array.from(document.querySelectorAll('.sim-cats button')).find(x=>new RegExp(rr).test(x.textContent.trim())); if(f){f.click(); return true} return false;},r);
const dragTo=async(itemRe,zoneKey)=>{
  await pg.evaluate((r)=>{const it=Array.from(document.querySelectorAll('.sim-item')).find(x=>new RegExp(r,'i').test(x.textContent)); if(it) it.scrollIntoView({block:'center'});},itemRe);
  await wait(250);
  const g=await pg.evaluate((r)=>{const it=Array.from(document.querySelectorAll('.sim-item')).find(x=>new RegExp(r,'i').test(x.textContent)); const gr=it?.querySelector('.sim-grip'); if(!gr) return null; const bb=gr.getBoundingClientRect(); return {x:bb.x+bb.width/2,y:bb.y+bb.height/2};},itemRe);
  if(!g) return {err:'no item'};
  await touch('touchStart',g.x,g.y); await wait(400);
  const z=await pg.evaluate((k)=>{const el=document.querySelector('[data-drop="'+k+'"]'); if(!el) return null; const bb=el.getBoundingClientRect(); return {x:bb.x+bb.width/2,y:bb.y+bb.height/2};},zoneKey);
  if(!z){ await touch('touchEnd',g.x,g.y); return {err:'no zone '+zoneKey}; }
  for(let i=1;i<=8;i++){ await touch('touchMove', g.x+(z.x-g.x)*i/8, g.y+(z.y-g.y)*i/8); await wait(35); }
  await wait(120); await touch('touchEnd',z.x,z.y); await wait(650);
  return {ok:true, toast:await pg.evaluate(()=>document.querySelector('.sim-toast')?.textContent||null)};
};
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'networkidle2',timeout:60000});
await wait(1200);
await pg.evaluate(()=>{const m=document.querySelector('.sim-modal'); const bb=m&&m.querySelector('button'); if(bb) bb.click();});
await wait(700);
await pg.evaluate(()=>{const s=Array.from(document.querySelectorAll('button')).find(x=>x.textContent.trim()==='Start'); if(s) s.click();});
await wait(900);
await pg.evaluate(()=>{const t=document.querySelector('.sim-cabtab'); if(t && t.getAttribute('aria-expanded')!=='true') t.click();});
await wait(400);
await cat('Lines and access'); await wait(300); await dragTo('cannula','hand');
await cat('Fluids'); await wait(300); await dragTo('crystalloid','hook');
await cat('Sedation and analgesia'); await wait(300); await dragTo('propofol','pumpB');
await pg.evaluate(()=>{const p=Array.from(document.querySelectorAll('.sim-pump'))[1]; const b=Array.from(p.querySelectorAll('button')).find(x=>/^Start$/.test(x.textContent.trim())); if(b) b.click();});
await wait(900);
await pg.evaluate(()=>{const p=Array.from(document.querySelectorAll('.sim-pump'))[1]; const b=Array.from(p.querySelectorAll('button')).find(x=>/Increase rate/.test(x.getAttribute('aria-label')||'')); if(b) b.click();});
await wait(700);
out.blockBtns=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump'))[1].querySelectorAll('button').length && Array.from(Array.from(document.querySelectorAll('.sim-pump'))[1].querySelectorAll('button')).map(x=>(x.getAttribute('aria-label')||x.textContent.trim()).slice(0,26)));
out.changeAnyway=await pg.evaluate(()=>{const p=Array.from(document.querySelectorAll('.sim-pump'))[1]; const b=Array.from(p.querySelectorAll('button')).find(x=>/change anyway/i.test(x.textContent)); if(b){b.click(); return true} return false;});
await wait(900);
out.afterAnyway=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump'))[1].textContent.replace(/\s+/g,' ').trim().slice(0,110));
out.logAfter=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent).slice(-3));
// unload then load a different drug
out.off=await pg.evaluate(()=>{const p=Array.from(document.querySelectorAll('.sim-pump'))[1]; const b=Array.from(p.querySelectorAll('button')).find(x=>/Take .* off channel/.test(x.getAttribute('aria-label')||'')); if(b){b.click(); return true} return false;});
await wait(600);
out.panelBAfterOff=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump'))[1].textContent.replace(/\s+/g,' ').trim().slice(0,60));
await cat('Vasopressors'); await wait(350);
out.reload=await dragTo('adrenaline','pumpB');
out.panelBReload=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-pump'))[1].textContent.replace(/\s+/g,' ').trim().slice(0,80));
// VF: 4x and poll
await pg.evaluate(()=>{const s=Array.from(document.querySelectorAll('.sim-speed button')).find(x=>x.textContent.trim()==='4×'); if(s) s.click();});
let vf=null; const trace=[];
for(let i=0;i<3;i++){
  await wait(1000);
  const st=await pg.evaluate(()=>({m:getComputedStyle(document.querySelector('.sim-bay-breath')).transform, defib:document.querySelector('.sim-defib .sim-vent-press')?.textContent||null, lg:Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent)}));
  if(i%8===0) trace.push((st.defib||'')+' '+st.m);
  if((st.defib||'').includes('VF')||st.lg.some(t=>/Ventricular fibrillation/.test(t))){ vf=st; break; }
}
out.vfReached=!!vf; out.vfTrace=trace;
if(vf){ const s=[]; for(let i=0;i<4;i++){ s.push(await pg.evaluate(()=>getComputedStyle(document.querySelector('.sim-bay-breath')).transform)); await wait(800);} out.vfSamples=s; }
console.log(JSON.stringify(out,null,1));
await b.close(); srv.close();
