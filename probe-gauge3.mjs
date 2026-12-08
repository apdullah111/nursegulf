import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4918);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const out=[];
for (const g of [20,22]) {
  const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await pg.goto('http://127.0.0.1:4918/nursegulf/sim/',{waitUntil:'load'});
  await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
  await (await pg.$('.sim-cabtab')).tap(); await wait(600);
  await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/lines and access/i.test(b.textContent)); if(t) t.click()});
  await wait(500);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); c.querySelector('.sim-give').click()});
  await wait(400);
  await pg.evaluate((g)=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); const p=[...c.querySelectorAll('.sim-gauge')].find(b=>b.textContent.trim()===g+' G'); p.click()}, g);
  await wait(500);
  const pills = await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); return [...c.querySelectorAll('.sim-dest')].map(b=>b.textContent.trim()+(b.getAttribute('aria-pressed')==='true'?'*':''))});
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/cannula/i.test(x.textContent)); [...c.querySelectorAll('.sim-dest')].find(b=>/Back of the hand/i.test(b.textContent)).click()});
  await wait(500);
  await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/^fluids/i.test(b.textContent)); if(t) t.click()});
  await wait(500);
  await pg.evaluate(()=>{const cells=[...document.querySelectorAll('.sim-cell')]; const c=cells.find(x=>/crystalloid/i.test(x.textContent)); c.querySelector('.sim-give').click()});
  await wait(300);
  await pg.evaluate(()=>{const d=document.querySelector('.sim-dest'); if(d) d.click()});
  await wait(400);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim().startsWith('4')); if(b) b.click()});
  await wait(200);
  const t0=Date.now();
  await wait(12000);
  const m = await pg.evaluate(()=>{
    const rect=[...document.querySelectorAll('.sim-bag rect')].find(r=>(r.getAttribute('fill')||'').indexOf('bagFluid')>=0);
    const hub=document.querySelector('.sim-hub-in rect');
    const hb=hub?hub.getBoundingClientRect():null; const hs=hub?getComputedStyle(hub):null;
    return {bagFill: rect? +(parseFloat(rect.getAttribute('height'))/13.2).toFixed(3):null,
            bagH: rect? rect.getAttribute('height'):null,
            hubFill: hs? hs.fill : null, hubW: hb? +hb.width.toFixed(2):null,
            map: +document.querySelector('.nm.map span')?.textContent};
  });
  out.push({g, wallSec:Math.round((Date.now()-t0)/1000), ...m, pills});
  await pg.screenshot({path:'/tmp/g4-'+g+'.png'});
  await pg.close();
}
console.log(JSON.stringify(out,null,1));
await b.close(); srv.close();
