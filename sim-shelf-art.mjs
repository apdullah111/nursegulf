import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4983;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});

for (const [w,h,tag] of [[360,800,'360'],[1280,900,'1280']]) {
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,deviceScaleFactor:3,isMobile:w<600,hasTouch:w<600});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(700);
  const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(bx.x,bx.y); await wait(1000);
  await pg.evaluate(()=>document.querySelector('.sim-items').scrollIntoView({block:'center'}));
  await wait(400);
  await (await pg.$('.sim-items')).screenshot({path:`/tmp/shelf-${tag}.png`});
  // open the vasopressors category and pick the adrenaline card to see the big art
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-cats button')].find(x=>/Vasopressors/.test(x.textContent)); b&&b.click();});
  await wait(500);
  await (await pg.$('.sim-items')).screenshot({path:`/tmp/shelf-pressors-${tag}.png`});
  // drag ghost: pointerdown on the first tile and move to the middle of the screen
  const g=await pg.evaluate(()=>{const e=document.querySelector('.sim-item');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.move(g.x,g.y); await pg.mouse.down(); await pg.mouse.move(Math.round(w/2),Math.round(h*0.45),{steps:6}); await wait(400);
  await pg.screenshot({path:`/tmp/ghost-${tag}.png`});
  await pg.mouse.up(); await wait(400);
  const err=await pg.evaluate(()=>document.querySelectorAll('.sim-item').length);
  console.log(tag,'tiles',err);
  await pg.close();
}
await b.close(); srv.close();
