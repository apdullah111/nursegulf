import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const PORT=4951;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;
  if(send(path.join('dist','index.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for (const [w,h,tag] of [[360,800,'360'],[1280,900,'1280']]) {
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,deviceScaleFactor:2,isMobile:w<600,hasTouch:w<600});
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await wait(2600);
  for (let i=0;i<6;i++){
    const st=await pg.evaluate(()=>({
      begin: !!document.querySelector('.sim-begin'),
      modal: !!document.querySelector('.sim-modal'),
      bay: !!document.querySelector('.sim-bay-photo'),
    }));
    if (st.bay && !st.modal && !st.begin) break;
    await pg.evaluate(()=>{
      const c=[...document.querySelectorAll('button')].find(b=>/close/i.test(b.getAttribute('aria-label')||''));
      if(c){c.click(); return;}
      document.querySelector('.sim-begin')?.click();
    });
    await wait(900);
  }
  await wait(1800);
  await pg.screenshot({path:`/tmp/bay-${tag}.png`});
  const fps=async()=>pg.evaluate(()=>new Promise(res=>{const d=[];let last=performance.now();let n=0;const f=(t)=>{d.push(t-last);last=t;n++;if(n<240)requestAnimationFrame(f);else{const s=d.slice(5).sort((a,b)=>a-b);const med=s[Math.floor(s.length/2)];res({median_ms:+med.toFixed(2),fps:+(1000/med).toFixed(1),p95_ms:+s[Math.floor(s.length*0.95)].toFixed(2)});}};requestAnimationFrame(f);}));
  if(tag==='360'){ console.log('FPS',JSON.stringify(await fps())); const cdp=await pg.target().createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate',{rate:4}); console.log('FPS_4x',JSON.stringify(await fps())); await cdp.send('Emulation.setCPUThrottlingRate',{rate:1}); }
  console.log('shot',tag);
  await pg.close();
}
await b.close(); srv.close();
