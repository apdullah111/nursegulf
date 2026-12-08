import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4979;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join('/downloads/block/dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('/downloads/block/dist',u,'index.html')))return;if(send(path.join('/downloads/block/dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const cdp=await pg.target().createCDPSession();
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'networkidle2',timeout:60000});
await wait(1200);
await pg.evaluate(()=>{const t=document.querySelector('.sim-cabtab'); if(t && t.getAttribute('aria-expanded')!=='true') t.click();}); await wait(600);
const tabs=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-cats button')).map(x=>x.textContent.trim()));
await pg.evaluate(()=>{const f=Array.from(document.querySelectorAll('.sim-cats button')).find(x=>/^Fluids/.test(x.textContent.trim())); if(f) f.click();}); await wait(600);
await pg.evaluate(()=>{const f=Array.from(document.querySelectorAll('.sim-cats button')).find(x=>/^Lines and access/.test(x.textContent.trim())); if(f) f.click();}); await wait(600);
const items=await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-item')).map(x=>x.textContent.trim().slice(0,40)));
const grip=await pg.evaluate(()=>{
  const it=Array.from(document.querySelectorAll('.sim-item')).find(x=>/cannula/i.test(x.textContent));
  if(!it) return null; const g=it.querySelector('.sim-grip'); const r=g.getBoundingClientRect();
  return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,item:it.textContent.trim().slice(0,50)};
});
console.log('TABS',JSON.stringify(tabs));
console.log('ITEMS',JSON.stringify(items));
console.log('GRIP',JSON.stringify(grip));
if(grip){
  const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,radiusX:6,radiusY:6,force:1}]});
  await touch('touchStart',grip.x,grip.y); await wait(250);
  const zone=await pg.evaluate(()=>{const z=document.querySelector('.sim-zone[data-drop="hand"]'); if(!z) return null; const r=z.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,label:z.textContent.trim()};});
  console.log('ZONE',JSON.stringify(zone));
  if(zone){ for(let i=1;i<=8;i++){ const x=grip.x+(zone.x-grip.x)*i/8, y=grip.y+(zone.y-grip.y)*i/8; await touch('touchMove',x,y); await wait(40);} await wait(150); await touch('touchEnd',zone.x,zone.y); await wait(700); }
  console.log('LOG',JSON.stringify(await pg.evaluate(()=>Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent))));
}
// VF: run at 4x until the rhythm is VF
await pg.evaluate(()=>{const s=Array.from(document.querySelectorAll('.sim-speed button')).find(x=>x.textContent.trim()==='4×'); if(s) s.click();});
let vf=null;
const seen=[];
for(let i=0;i<60;i++){
  await wait(1000);
  const st=await pg.evaluate(()=>({log:Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent), m:document.querySelector('.sim-bay-breath')?getComputedStyle(document.querySelector('.sim-bay-breath')).transform:null, defib:document.querySelector('.sim-defib .sim-vent-press')?.textContent||null, vit:Array.from(document.querySelectorAll('.sim-cab-vitals span')).map(x=>x.textContent)}));
  if(i%5===0) seen.push((st.defib||'')+' | '+JSON.stringify(st.vit));
  if((st.defib||'').includes('VF')||st.log.some(t=>/Ventricular fibrillation/.test(t))){ vf=st; break; }
}
console.log('TRACE',JSON.stringify(seen));
console.log('VF',JSON.stringify(vf));
if(vf){ const samples=[]; for(let i=0;i<5;i++){ samples.push(await pg.evaluate(()=>getComputedStyle(document.querySelector('.sim-bay-breath')).transform)); await wait(900);} console.log('VF-SAMPLES',JSON.stringify(samples)); }
await b.close(); srv.close();
