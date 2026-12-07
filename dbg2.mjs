import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4953;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;
  if(send(path.join('dist','index.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900,deviceScaleFactor:1});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
await wait(1500);
for (let i=0;i<6;i++){
  const st=await pg.evaluate(()=>({begin:!!document.querySelector('.sim-begin'),modal:!!document.querySelector('.sim-modal'),bay:!!document.querySelector('.sim-bay-photo')}));
  if(st.bay&&!st.modal&&!st.begin) break;
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('button')].find(b=>/close/i.test(b.getAttribute('aria-label')||'')); if(c){c.click();return;} document.querySelector('.sim-begin')?.click();});
  await wait(800);
}
await wait(900);
console.log('BTNS', await pg.evaluate(()=>document.querySelectorAll('.sim-callbtn').length));
console.log('CALL', await pg.evaluate(()=>{const bs=[...document.querySelectorAll('.sim-callbtn')]; bs.forEach(b=>b.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}))); return 'dispatched '+bs.length;}));
await wait(600);
console.log('PANEL', await pg.evaluate(()=>({call:document.querySelectorAll('.sim-call').length, opts:document.querySelectorAll('.sim-call-opts button').length, txt:(document.querySelector('.sim-call-say')?.textContent||'').slice(0,60)})));
await pg.screenshot({path:'/tmp/call-1280.png'});
console.log(await pg.evaluate(()=>{
  const g=(s)=>{const e=document.querySelector(s); if(!e)return 'missing'; const r=e.getBoundingClientRect(); const c=getComputedStyle(e); return {w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.x),y:Math.round(r.y),disp:c.display,pos:c.position,of:c.objectFit,src:e.currentSrc?e.currentSrc.split('/').pop():''};};
  return {stage:g('.sim-stage'), bay:g('.sim-bay'), photo:g('.sim-bay-photo'), svg:g('.sim-svg'), page:g('.sim-page')};
}));
await pg.close(); await b.close(); srv.close();
