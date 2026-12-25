import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4989;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(600);
const clickAt=async(sel)=>{const p=await pg.evaluate((s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};},sel); if(!p) throw new Error('no '+sel); await pg.mouse.click(p.x,p.y); };
await clickAt('.sim-begin'); await wait(800);
await clickAt('.sim-cabtab'); await wait(600);
const tile=await pg.evaluate(()=>{const e=[...document.querySelectorAll('.sim-item')].find(x=>x.textContent.includes('Noradrenaline')); const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
await pg.mouse.move(tile.x,tile.y); await pg.mouse.down(); await wait(150);
const pump=await pg.evaluate(()=>{const e=document.querySelector('.sim-pump'); const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
await pg.mouse.move(pump.x,pump.y,{steps:10}); await wait(300);
await pg.mouse.up(); await wait(600);
console.log('PUMP', JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-pump')?.textContent.replace(/\s+/g,' ').slice(0,90))));
// now the cannula: open drawer, switch to Lines and access, drag to the hand zone via the sheet
await clickAt('.sim-cabtab'); await wait(400);
if(!(await pg.evaluate(()=>document.querySelector('.sim-shelf').classList.contains('open')))) await clickAt('.sim-cabtab');
await wait(400);
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-cats button')].find(x=>/Lines and access/.test(x.textContent)); if(b) b.click();});
await wait(400);
const can=await pg.evaluate(()=>{const e=[...document.querySelectorAll('.sim-item')].find(x=>x.textContent.includes('cannula')); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
console.log('cannula tile', JSON.stringify(can));
if(can){
  await pg.mouse.move(can.x,can.y); await pg.mouse.down(); await wait(150);
  await pg.mouse.move(180,420,{steps:8}); await wait(400);
  const zone=await pg.evaluate(()=>{const e=document.querySelector('.sim-zone'); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),t:e.textContent.slice(0,40)};});
  console.log('zone', JSON.stringify(zone));
  if(zone){ await pg.mouse.move(zone.x,zone.y,{steps:5}); await wait(200); await pg.mouse.up(); await wait(800); }
}
console.log('LOG', JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-log')?.textContent.replace(/\s+/g,' ').slice(-200))));
await pg.screenshot({path:'/tmp/drawer-after-360.png'});
await b.close(); srv.close();
