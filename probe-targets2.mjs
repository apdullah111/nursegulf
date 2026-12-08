import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4921);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const W of [360,390]) {
  const pg=await b.newPage(); await pg.setViewport({width:W,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await pg.goto('http://127.0.0.1:4921/nursegulf/sim/',{waitUntil:'load'});
  await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
  await (await pg.$('.sim-cabtab')).tap(); await wait(700);
  const r = await pg.evaluate(()=>{
    const bad={};
    const add=(e,label)=>{const b=e.getBoundingClientRect(); if(b.width<24||b.height<24){const k=(e.className||e.tagName)+'|'+label.slice(0,18); bad[k]={w:+b.width.toFixed(1),h:+b.height.toFixed(1),n:(bad[k]?.n||0)+1}}};
    document.querySelectorAll('button,[role=button],input,select').forEach(e=>add(e,(e.textContent||e.getAttribute('aria-label')||'').trim()));
    const cats=[...document.querySelectorAll('.sim-cats button')].map(b=>{const r=b.getBoundingClientRect(); return {t:b.textContent.trim().slice(0,18), w:+r.width.toFixed(1), h:+r.height.toFixed(1)}});
    return {cats, bad:Object.entries(bad).sort((a,b)=>(a[1].h*b[1].w)-(b[1].h*a[1].w)).slice(0,14)};
  });
  console.log('=== W='+W);
  console.log('cats', JSON.stringify(r.cats));
  r.bad.forEach(([k,v])=>console.log('  ', k, v.w+'x'+v.h, 'x'+v.n));
  await pg.close();
}
await b.close(); srv.close();
