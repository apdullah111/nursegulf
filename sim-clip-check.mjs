import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4986;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const w of [360,1280]) {
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:900,deviceScaleFactor:2,isMobile:w<600,hasTouch:w<600});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(600);
  const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(bx.x,bx.y); await wait(800);
  for (const name of ['Vasopressors','Fluids','Lines and access','Sedation and analgesia','Reversal and antidotes','Muscle relaxants','Cardiac and anticholinergic','Anticoagulants, antiemetics, high-risk']) {
    await pg.evaluate((n)=>{const b=[...document.querySelectorAll('.sim-cats button')].find(x=>x.textContent.trim().startsWith(n)); if(b) b.click();},name);
    await wait(220);
    const r=await pg.evaluate(()=>[...document.querySelectorAll('.sim-item')].map(it=>{const n=it.querySelector('.sim-item-t b'); const s=it.querySelector('.sim-item-t i'); return {name:n?n.textContent:'', nameClip:n? n.scrollWidth>n.clientWidth+1:false, str:s?s.textContent:'', strClip:s? s.scrollWidth>s.clientWidth+1:false};}));
    for(const x of r) if(x.nameClip||x.strClip) console.log('CLIPPED', w, JSON.stringify(x));
    if(r.length) console.log(w, name, r.length, 'tiles checked');
  }
  await pg.close();
}
await b.close(); srv.close();
