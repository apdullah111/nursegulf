import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4938;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;
  if(send(path.join('dist','index.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const touch of [true,false]) {
  const pg=await b.newPage();
  await pg.setViewport({width:430,height:932,deviceScaleFactor:2,isMobile:touch,hasTouch:touch});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
  await wait(1500);
  await pg.evaluate(()=>{const x=document.querySelector('.sim-begin'); if(x)x.click();});
  await wait(1000);
  await pg.evaluate(()=>{const x=[...document.querySelectorAll('.sim-cats button')].find(y=>y.textContent.startsWith('Fluids')); if(x)x.click();});
  await wait(400);
  const pos=async(s)=>pg.evaluate((S)=>{const e=document.querySelector(S); if(!e)return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};},s);
  const a=await pos('.sim-items .sim-item:nth-child(1)'), z=await pos('.sim-hook');
  await pg.mouse.move(a.x,a.y); await pg.mouse.down();
  for(let i=1;i<=10;i++){await pg.mouse.move(a.x+(z.x-a.x)*i/10,a.y+(z.y-a.y)*i/10); await wait(20);}
  await pg.mouse.up(); await wait(800);
  const log=await pg.evaluate(()=>document.querySelector('.sim-log')?.innerText.replace(/\n/g,' ').slice(-70));
  console.log('hasTouch='+touch, '->', /Crystalloid/.test(log||'') ? 'DRAG WORKS' : 'drag did not land', '|', log);
  await pg.close();
}
await b.close(); srv.close();
