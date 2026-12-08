import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg'};
const PORT=Number(process.argv[2]||4933);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;
  if(send(path.join('dist','index.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const W=Number(process.argv[3]||430), H=Number(process.argv[4]||932);
const pg=await b.newPage();
await pg.setViewport({width:W,height:H,deviceScaleFactor:2,isMobile:true,hasTouch:true});
pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,240)));
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
await wait(2200);
// the site's own gate takes the first click from a stranger: close it, as a returning visitor would
const closed=await pg.evaluate(()=>{
  const d=document.querySelector('[class*="ng-auth"]');
  if(!d) return 'no-gate';
  const x=d.querySelector('button[aria-label*="lose" i], .ng-auth-x, button[class*="close"]');
  if(x){x.click(); return 'closed';}
  return 'gate-open';
});
console.log('gate:',closed);
await wait(600);
await pg.evaluate(()=>window.scrollTo(0,0));
await pg.screenshot({path:'/tmp/sim-1-prebrief.png'});
const begin=await pg.$('.sim-begin');
if(begin){await begin.click(); await wait(1200);}
await pg.evaluate(()=>window.scrollTo(0,0));
await wait(1500);
await pg.screenshot({path:'/tmp/sim-2-bay.png'});
const center=async(sel)=>pg.evaluate((s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};},sel);
const dragTo=async(fromSel,toSel)=>{
  const a=await center(fromSel), z=await center(toSel);
  if(!a||!z) return console.log('missing',fromSel,toSel);
  await pg.mouse.move(a.x,a.y); await pg.mouse.down();
  for(let i=1;i<=12;i++){await pg.mouse.move(a.x+(z.x-a.x)*i/12, a.y+(z.y-a.y)*i/12); await wait(16);}
  await pg.mouse.up(); await wait(900);
};
// hang the fluid on the hook
await dragTo('.sim-item:nth-child(3)','.sim-hook');
await wait(1400);
await pg.screenshot({path:'/tmp/sim-3-fluid.png'});
// load noradrenaline into the pump and start it
await dragTo('.sim-item:nth-child(1)','.sim-pump');
const go=await pg.$('.sim-pump-go'); if(go) await go.click();
await wait(6000);
await pg.evaluate(()=>window.scrollTo(0,0));
await pg.screenshot({path:'/tmp/sim-4-running.png'});
const st=await pg.evaluate(()=>{
  const n=document.querySelector('.sim-mon-nums')?.innerText.replace(/\n/g,' ');
  const l=document.querySelector('.sim-log')?.innerText.replace(/\n/g,' | ');
  return {vitals:n, log:l, pump:document.querySelector('.sim-pump')?.className};
});
console.log(JSON.stringify(st,null,1));
await b.close(); srv.close();
