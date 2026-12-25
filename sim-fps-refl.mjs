import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4994;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const measure=async(pg,ms)=>pg.evaluate((ms)=>new Promise(done=>{
  const d=[]; let last=performance.now(); const end=last+ms;
  const tick=(t)=>{ d.push(t-last); last=t; if(t<end) requestAnimationFrame(tick); else done(d); };
  requestAnimationFrame(tick);
}),ms);
const stats=(d)=>{ const s=[...d].sort((a,b)=>a-b); const q=(p)=>s[Math.min(s.length-1,Math.floor(p*s.length))]; return {n:s.length, median:+q(.5).toFixed(1), p95:+q(.95).toFixed(1), max:+s[s.length-1].toFixed(1)}; };
for (const vp of [{width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true},{width:1280,height:900,deviceScaleFactor:1}]) {
  const pg=await b.newPage(); await pg.setViewport(vp);
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(500);
  const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(bx.x,bx.y);
  await wait(3000); // warm-up, discarded
  const set=(on)=>pg.evaluate((on)=>{const e=document.querySelector('.sim-refl'); if(!e) return false; e.style.display = on?'block':'none'; return true;},on);
  const out={vp:vp.width, runs:[]};
  for (const on of [true,false,true,false]) {
    const ok = await set(on); await wait(400);
    const d = await measure(pg, 6000);
    out.runs.push({refl:on?'on':'off', present:ok, ...stats(d)});
  }
  // visual check with the reflection on
  await set(true); await wait(400);
  await pg.screenshot({path:`/tmp/refl-${vp.width}.png`});
  console.log(JSON.stringify(out));
  await pg.close();
}
await b.close(); srv.close();
