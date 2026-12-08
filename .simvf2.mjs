import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=4993; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'networkidle2',timeout:60000});
await wait(1000);
await pg.evaluate(()=>{const m=document.querySelector('.sim-modal'); const bb=m&&m.querySelector('button'); if(bb) bb.click();});
await wait(600);
await pg.evaluate(()=>{const s=Array.from(document.querySelectorAll('button')).find(x=>x.textContent.trim()==='Start'); if(s) s.click();});
await wait(600);
const disc=await pg.evaluate(()=>{const b=Array.from(document.querySelectorAll('button')).find(x=>/Disconnect at the patient end/.test(x.textContent)); if(b){b.click(); return true} return false;});
console.log('DISCONNECT',disc);
await pg.evaluate(()=>{const s=Array.from(document.querySelectorAll('.sim-speed button')).find(x=>x.textContent.trim()==='4×'); if(s) s.click();});
const trace=[]; let vf=null;
for(let i=0;i<90;i++){
  await wait(1000);
  const st=await pg.evaluate(()=>({m:getComputedStyle(document.querySelector('.sim-bay-breath')).transform, defib:document.querySelector('.sim-defib .sim-vent-press')?.textContent||null, vit:Array.from(document.querySelectorAll('.sim-cab-vitals span')).map(x=>x.textContent).join(' '), lg:Array.from(document.querySelectorAll('.sim-log .l')).map(x=>x.textContent)}));
  if(i%10===0) trace.push(i+'s '+st.vit);
  if((st.defib||'').includes('VF')||st.lg.some(t=>/Ventricular fibrillation/.test(t))){ vf=st; break; }
}
console.log('TRACE',JSON.stringify(trace));
if(vf){ const s=[]; for(let i=0;i<5;i++){ s.push(await pg.evaluate(()=>getComputedStyle(document.querySelector('.sim-bay-breath')).transform)); await wait(900);} console.log('VF',JSON.stringify({defib:vf.defib,samples:s,log:vf.lg.slice(-2)})); } else console.log('VF-NOT-REACHED');
await b.close(); srv.close();
