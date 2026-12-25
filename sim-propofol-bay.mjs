import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4999;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,200)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
for(let i=0;i<8;i++){
  const st=await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sim-modal')].find(x=>/Before you begin|Create your account/i.test(x.textContent));return {block:!!m, which:m?(/Create your account/i.test(m.textContent)?'gate':'pre'):'', bay:!!document.querySelector('.sim-bay-photo')};});
  if(st.bay&&!st.block){await wait(700);break;}
  if(st.which==='gate'){await pg.evaluate(()=>document.querySelector('.ng-overlay[data-open] [aria-label="Close"]')?.click());await wait(900);continue;}
  if(st.which==='pre'){await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());await wait(1100);continue;}
  await wait(400);
}
const clickText=async(sel,txt)=>{const ok=await pg.evaluate((s,t)=>{const e=[...document.querySelectorAll(s)].find(x=>x.textContent.trim().startsWith(t)); if(!e) return false; e.click(); return true;},sel,txt); await wait(500); return ok;};
console.log('sedation category', await clickText('.sim-cats button','Sedation'));
const cards=await pg.evaluate(()=>[...document.querySelectorAll('.sim-shelf .sim-item, .sim-drawer .sim-item, [class*=sim-]')].filter(x=>/Propofol/.test(x.textContent)).map(x=>x.className+' :: '+x.textContent.trim().slice(0,90)).slice(0,4));
console.log('propofol cards', JSON.stringify(cards));
await pg.evaluate(()=>{const e=[...document.querySelectorAll('button,div')].find(x=>/^Propofol/.test(x.textContent.trim())&&x.textContent.trim().length<160); e?.scrollIntoView({block:'center'});});
await wait(600);
await pg.screenshot({path:'/tmp/propofol-shelf-360.png'});
const geo=await pg.evaluate(()=>{const e=[...document.querySelectorAll('button,div')].find(x=>/^Propofol/.test(x.textContent.trim())&&x.textContent.trim().length<160); if(!e) return {found:false}; const r=e.getBoundingClientRect(); return {found:true,x:Math.round(r.x),w:Math.round(r.width),inView:r.x>=0&&r.right<=innerWidth,docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,text:e.textContent.trim().slice(0,80)};});
console.log('geometry', JSON.stringify(geo));
await b.close(); srv.close();
