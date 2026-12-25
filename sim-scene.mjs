import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4987;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});

async function open(w,h){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,deviceScaleFactor:2,isMobile:w<600,hasTouch:w<600});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(600);
  const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(bx.x,bx.y); await wait(1200);
  return pg;
}

// untouched first-visit scene
for (const [w,h,tag] of [[360,800,'360'],[1280,900,'1280']]) {
  const pg=await open(w,h);
  await wait(1500);
  await pg.screenshot({path:`/tmp/scene-${tag}.png`, fullPage:true});
  await pg.screenshot({path:`/tmp/scene-${tag}-a.png`});
  await wait(700);
  await pg.screenshot({path:`/tmp/scene-${tag}-b.png`});
  const v=await pg.evaluate(()=>({mon:document.querySelector('.sim-mon')?.getBoundingClientRect().toJSON(), stage:document.querySelector('.sim-stage')?.getBoundingClientRect().toJSON(), shelf:document.querySelector('.sim-shelf')?.getBoundingClientRect().toJSON(), nums:document.querySelector('.sim-mon')?.textContent.replace(/\s+/g,' ').slice(0,120)}));
  console.log(tag, JSON.stringify(v));
  await pg.close();
}

// after two actions: cannula sited and bag hung, 1280
const pg=await open(1280,900);
const findTile=async(id)=>{
  for (const cat of ['Vasopressors','Fluids','Lines and access','Sedation and analgesia','Reversal and antidotes','Muscle relaxants','Cardiac and anticholinergic','Anticoagulants, antiemetics, high-risk']) {
    await pg.evaluate((n)=>{const b=[...document.querySelectorAll('.sim-cats button')].find(x=>x.textContent.trim().startsWith(n)); if(b) b.click();},cat);
    await wait(250);
    const t=await pg.evaluate((i)=>{const e=[...document.querySelectorAll('.sim-item')].find(x=>x.textContent.includes(i)); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};},id);
    if (t) return t;
  }
  return null;
};
const drop=async(id)=>{
  const t=await findTile(id);
  if(!t) throw new Error('no tile '+id);
  await pg.mouse.move(t.x,t.y); await pg.mouse.down(); await pg.mouse.move(640,430,{steps:8}); await wait(500);
  const z=await pg.evaluate(()=>{const e=document.querySelector('.sim-zone'); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  if(!z) throw new Error('no zone');
  await pg.mouse.move(z.x,z.y,{steps:4}); await wait(200); await pg.mouse.up(); await wait(800);
};
await drop('Peripheral cannula');
await drop('Balanced crystalloid');
await wait(1200);
await pg.screenshot({path:'/tmp/scene-1280-devices.png', fullPage:true});
console.log('after', JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-log')?.textContent.replace(/\s+/g,' ').slice(-160))));
await pg.close();
await b.close(); srv.close();
