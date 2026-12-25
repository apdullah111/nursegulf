/* reach an arrest on the page and read what the debrief says about it */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4903);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4903/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1000);
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4')));
if(sp.asElement()) await sp.asElement().tap();
const t0=Date.now(); let vf=null;
const stopped=await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(b=>/^(Stop|Pause)\b/i.test(b.textContent.trim()));if(btn){btn.click();return btn.textContent.trim()}return null});
console.log('vent control clicked:', stopped);
for(let i=0;i<40;i++){
  const v=await pg.evaluate(()=>({map:document.querySelector('.nm.map span')?.textContent, hr:document.querySelector('.nm.hr span')?.textContent, spo2:document.querySelector('.nm.spo2 span')?.textContent}));
  if(v.hr==='—'||v.map==='0'){ vf={wall:+((Date.now()-t0)/1000).toFixed(0), ...v}; break; }
  if(i%8===0) console.log('t', +((Date.now()-t0)/1000).toFixed(0), JSON.stringify(v));
  await wait(2000);
}
console.log('ARREST', JSON.stringify(vf));
if(vf){
  await pg.screenshot({path:'/tmp/arrest-360.png'});
  const db=await pg.evaluateHandle(()=>[...document.querySelectorAll('button')].find(b=>/Debrief/i.test(b.textContent)));
  if(db.asElement()){ await db.asElement().tap(); await wait(900);
    const txt=await pg.evaluate(()=>({lead:document.querySelector('.sim-lead')?.textContent.replace(/\s+/g,' ').trim(), contracts:[...document.querySelectorAll('.sim-contract')].map(x=>x.textContent.replace(/\s+/g,' ').trim())}));
    console.log('DEBRIEF', JSON.stringify(txt).slice(0,1400));
    await pg.screenshot({path:'/tmp/debrief-360.png'});
  } else console.log('NO DEBRIEF BUTTON');
}
await b.close(); srv.close();
