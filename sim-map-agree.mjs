import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4993;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const vp of [{width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true},{width:1280,height:900,deviceScaleFactor:1}]) {
  const pg=await b.newPage();
  await pg.setViewport(vp);
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(600);
  const bx=await pg.evaluate(()=>{const e=document.querySelector('.sim-begin');const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
  await pg.mouse.click(bx.x,bx.y); await wait(900);
  const tab=await pg.evaluate(()=>{const e=document.querySelector('.sim-cabtab');if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),w:Math.round(r.width)};});
  if (tab && tab.w>0) { await pg.mouse.click(tab.x,tab.y); await wait(700); }
  // sample both DOM numbers inside the same animation frame, 90 frames
  const res=await pg.evaluate(()=>new Promise((done)=>{
    const keys=[['hr','.nm.hr span'],['spo2','.nm.spo2 span'],['map','.nm.map span'],['rr','.nm.rr span']];
    const dk={hr:1,spo2:2,map:3,rr:4};
    const pairs=[]; let n=0;
    const tick=()=>{
      const row={};
      for(const [k,sel] of keys){
        const m=document.querySelector(sel);
        const d=document.querySelector('.sim-cab-vitals span:nth-child('+dk[k]+') b');
        row[k]=[m?m.textContent.trim():'?', d?d.textContent.trim():'?'];
      }
      pairs.push(row);
      if(++n<90) requestAnimationFrame(tick); else done(pairs);
    };
    requestAnimationFrame(tick);
  }));
  const bad=res.filter(r=>Object.keys(r).some(k=>r[k][0]!==r[k][1]));
  const sample=res.slice(0,4).map(r=>({hr:r.hr.join('/'),spo2:r.spo2.join('/'),map:r.map.join('/'),rr:r.rr.join('/')}));
  console.log(JSON.stringify({vp:vp.width, frames:res.length, mismatchedFrames:bad.length, sample},null,0));
  await pg.close();
}
await b.close(); srv.close();
