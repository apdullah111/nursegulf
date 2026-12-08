import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4984;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:4,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(700);
const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
await pg.mouse.click(bx.x,bx.y); await wait(1000);
for (const pair of [['Fluids','fluids'],['Lines and access','devices'],['Vasopressors','pressors']]) {
  await pg.evaluate((n)=>{const b=[...document.querySelectorAll('.sim-cats button')].find(x=>x.textContent.trim().startsWith(n)); if(b) b.click();},pair[0]);
  await wait(450);
  await pg.evaluate(()=>document.querySelector('.sim-items').scrollIntoView({block:'center'}));
  await wait(250);
  const el=await pg.$('.sim-items');
  await el.screenshot({path:'/tmp/cat-'+pair[1]+'.png'});
  const n=await pg.evaluate(()=>document.querySelectorAll('.sim-item').length);
  console.log(pair[0], n);
}
await b.close(); srv.close();
