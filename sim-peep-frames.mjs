import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4996;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:1400,deviceScaleFactor:2});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
for(let i=0;i<8;i++){
  const st=await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sim-modal')].find(x=>/Before you begin|Create your account/i.test(x.textContent));return {block:!!m, which:m?(/Create your account/i.test(m.textContent)?'gate':'pre'):'', bay:!!document.querySelector('.sim-bay-photo')};});
  if(st.bay&&!st.block){await wait(700);break;}
  if(st.which==='gate'){await pg.evaluate(()=>document.querySelector('.ng-overlay[data-open] [aria-label="Close"]')?.click());await wait(900);continue;}
  if(st.which==='pre'){await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());await wait(1100);continue;}
  await wait(400);
}
const read=(pg)=>pg.evaluate(()=>({map:document.querySelector('.nm.map span')?.textContent,spo2:document.querySelector('.nm.spo2 span')?.textContent,hr:document.querySelector('.nm.hr span')?.textContent,press:document.querySelector('.sim-vent-press')?.textContent,peep:[...document.querySelectorAll('.sim-vent-row')].find(r=>/^PEEP/.test(r.textContent))?.textContent.trim()}));
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-vent button')].find(x=>x.textContent.trim()==='Start'); b?.click();});
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.trim()==='4\u00d7'); b?.click();});
await wait(12000);
await pg.evaluate(()=>document.querySelector('.sim-vent-suction')?.click());
await wait(3000);
const base=await read(pg);
for(let i=0;i<10;i++){ await pg.evaluate(()=>{const b=document.querySelector('.sim-vent [aria-label="Raise PEEP"]'); b?.click();}); await wait(120); }
await wait(20000);
const high=await read(pg);
await pg.screenshot({path:'/tmp/peep-cost-1280.png'});
console.log(JSON.stringify({base,high}));
await b.close(); srv.close();
