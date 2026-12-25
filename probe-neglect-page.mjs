/* The neglect model, on the real page at 360, at 4x, doing nothing at all. */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR=process.argv[2]||'dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4901);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4901/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1200);
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4')));
if(sp.asElement()) await sp.asElement().tap(); else console.log('NO SPEED BUTTON');
await wait(400);
const samples=[];
const t0=Date.now();
for(let i=0;i<75;i++){
  const v=await pg.evaluate(()=>({map:document.querySelector('.nm.map span')?.textContent, hr:document.querySelector('.nm.spo2')?document.querySelector('.nm.hr span')?.textContent:null, spo2:document.querySelector('.nm.spo2 span')?.textContent,
    rhythm:(document.querySelector('.sim-mon')?.textContent||'').includes('VF')?'vf':null,
    alarms:[...document.querySelectorAll('.sim-alarm, .sim-alarms *')].map(x=>x.textContent.trim()).filter(Boolean).slice(0,4)}));
  samples.push({wall:+((Date.now()-t0)/1000).toFixed(0), ...v});
  await wait(900);
  if(v.rhythm==='vf') break;
}
const firstLow=samples.find(s=>+s.map<45);
const vf=samples.find(s=>s.rhythm==='vf');
console.log('FIRST MAP<45 at wall', firstLow?firstLow.wall+'s':'never', JSON.stringify(firstLow||null));
console.log('VF at wall', vf?vf.wall+'s':'not within 70 s');
console.log('SAMPLES', JSON.stringify(samples.filter((_,i)=>i%6===0).map(s=>({w:s.wall,map:s.map,hr:s.hr,spo2:s.spo2}))));
await pg.screenshot({path:'/tmp/neglect-360.png'});
await b.close(); srv.close();
