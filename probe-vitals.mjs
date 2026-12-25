import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5095);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5095/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1400);
const read=()=>pg.evaluate(()=>{
  const mon=document.querySelector('.sim-mon');
  const cell=(lbl)=>{const s=[...(mon?.querySelectorAll('span')||[])].find(x=>(x.textContent||'').trim().endsWith(lbl)&&x.querySelector('b')); return s?.querySelector('b')?.textContent?.trim()||''};
  const dv=document.querySelector('.sim-cab-vitals'); const dr=dv?.getBoundingClientRect();
  const strip=document.querySelector('.sim-vstrip'); const sr=strip?.getBoundingClientRect();
  const vis=(r)=>!!r&&r.height>0&&r.bottom>0&&r.top<innerHeight;
  return {monitor:{map:cell('MAP'),hr:cell('HR'),spo2:cell('SpO₂')},
    drawer:{present:!!dv, visible:vis(dr), rect:dr?{t:Math.round(dr.top),b:Math.round(dr.bottom)}:null, text:dv?.textContent.replace(/\s+/g,' ').trim()||''},
    strip:{present:!!strip, visible:vis(sr), rect:sr?{t:Math.round(sr.top),b:Math.round(sr.bottom)}:null, text:strip?.textContent.replace(/\s+/g,' ').trim()||''},
    monCovered: (()=>{if(!mon)return null;const r=mon.getBoundingClientRect();const at=document.elementFromPoint(Math.min(Math.max(r.left+r.width/2,1),innerWidth-1),Math.min(Math.max(r.top+r.height/2,1),innerHeight-1));return !(at&&(at===mon||mon.contains(at)))})()};
});
console.log('CLOSED',JSON.stringify(await read()));
await (await pg.$('.sim-cabtab')).tap(); await wait(1200);
const open=await read(); console.log('DRAWER OPEN',JSON.stringify(open));
await pg.screenshot({path:'/tmp/vitals-open.png'});
// close and scroll to the dock
await (await pg.$('.sim-cabtab')).tap(); await wait(600);
await pg.evaluate(()=>window.scrollTo(0, document.body.scrollHeight)); await wait(900);
const scrolled=await read(); console.log('SCROLLED',JSON.stringify(scrolled));
await pg.screenshot({path:'/tmp/vitals-strip.png'});
console.log('EQUAL', JSON.stringify({drawerVsMonitor: open.monitor, stripVsMonitor: scrolled.monitor, stripText: scrolled.strip.text}));
await b.close(); srv.close(); process.exit(0);
