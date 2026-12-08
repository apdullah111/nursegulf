import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4919);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4919/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
await (await pg.$('.sim-cabtab')).tap(); await wait(600);
const cats = await pg.evaluate(()=>[...document.querySelectorAll('.sim-cats button')].map(b=>b.textContent.trim()));
const report=[];
for (const c of cats) {
  await pg.evaluate((c)=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>b.textContent.trim()===c); t.click()}, c);
  await wait(400);
  const n = await pg.evaluate(()=>document.querySelectorAll('.sim-cell .sim-give').length);
  for (let i=0;i<n;i++) {
    const r = await pg.evaluate((i)=>{
      const cell=[...document.querySelectorAll('.sim-cell')].filter(x=>x.querySelector('.sim-give'))[i];
      cell.querySelector('.sim-give').click();
      return new Promise(res=>setTimeout(()=>{
        const dests=[...cell.querySelectorAll('.sim-dest')];
        const bad=dests.filter(d=>{const r=d.getBoundingClientRect(); return !(r.top>=0&&r.bottom<=800)}).map(d=>d.textContent.trim());
        res({name:(cell.querySelector('.sim-item b')||{}).textContent, count:dests.length, offscreen:bad});
      },260));
    }, i);
    if (r.offscreen.length) report.push({cat:c, ...r});
    await pg.evaluate((i)=>{const cell=[...document.querySelectorAll('.sim-cell')].filter(x=>x.querySelector('.sim-give'))[i]; const g=cell.querySelector('.sim-give'); if(g.getAttribute('aria-expanded')==='true') g.click()}, i);
    await wait(120);
  }
}
console.log('CATEGORIES', cats.length, '| cells whose destination fell below the fold:', report.length);
if (report.length) console.log(JSON.stringify(report.slice(0,6)));
/* zoomed hub, both gauges */
for (const g of [20,22]) {
  await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/lines and access/i.test(b.textContent)); t.click()});
  await wait(400);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); c.querySelector('.sim-give').click()});
  await wait(300);
  await pg.evaluate((g)=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); [...c.querySelectorAll('.sim-gauge')].find(b=>b.textContent.trim()===g+' G').click()}, g);
  await wait(300);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); [...c.querySelectorAll('.sim-dest')].find(b=>/Back of the hand/i.test(b.textContent)).click()});
  await wait(600);
  await pg.evaluate(()=>{const b=document.querySelector('.sim-cabtab'); if(b && /close/i.test(b.textContent)) b.click()});
  await wait(500);
  const box = await pg.evaluate(()=>{const h=document.querySelector('.sim-hub-in rect'); const r=h.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}});
  await pg.setViewport({width:360,height:800,deviceScaleFactor:12,isMobile:true,hasTouch:true});
  await wait(700);
  const box2 = await pg.evaluate(()=>{const h=document.querySelector('.sim-hub-in rect'); const r=h.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}});
  await pg.screenshot({path:'/tmp/hub-'+g+'.png', clip:{x:Math.max(0,box2.x-22), y:Math.max(0,box2.y-22), width:44, height:44}});
  console.log('hub shot', g, JSON.stringify(box2));
  await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await wait(400);
}
await b.close(); srv.close();
