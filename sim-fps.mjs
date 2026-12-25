import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4991;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const vp of [[360,800,'360'],[1280,900,'1280']]) {
  const pg=await b.newPage();
  await pg.setViewport({width:vp[0],height:vp[1],deviceScaleFactor:2,isMobile:vp[0]<600,hasTouch:vp[0]<600});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(500);
  const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(bx.x,bx.y); await wait(800);
  const sample=async(label)=>{
    const r=await pg.evaluate(()=>new Promise((res)=>{
      const t=[]; let last=performance.now(); let n=0;
      const step=(now)=>{ t.push(now-last); last=now; if(++n<300) requestAnimationFrame(step); else res(t.slice(5)); };
      requestAnimationFrame(step);
    }));
    r.sort((a,b)=>a-b);
    const med=r[Math.floor(r.length/2)], p95=r[Math.floor(r.length*0.95)];
    console.log(label, JSON.stringify({frames:r.length, medianMs:+med.toFixed(2), p95Ms:+p95.toFixed(2), fps:+(1000/med).toFixed(1)}));
  };
  await sample(vp[2]+' idle');
  if (vp[0]<900){ await pg.evaluate(()=>document.querySelector('.sim-cabtab').click()); await wait(600); await sample(vp[2]+' drawer-open'); }
  await pg.close();
}
await b.close(); srv.close();
