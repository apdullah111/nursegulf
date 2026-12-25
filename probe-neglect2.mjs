/* the compressed clock, the arrest it produces, and what the debrief says about it */
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4902);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4902/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await wait(800);
const clock=await pg.evaluate(()=>{const e=document.querySelector('.sim-clock');if(!e)return null;const r=e.getBoundingClientRect();const st=getComputedStyle(e);return {text:e.textContent.replace(/\s+/g,' ').trim(), visible:r.height>0&&r.width>0, top:Math.round(r.top), bottom:Math.round(r.bottom), fontSize:st.fontSize, vh:innerHeight, scrollH:document.querySelector('.sim-mscroll')?.scrollHeight, clientH:document.querySelector('.sim-mscroll')?.clientHeight}});
console.log('CLOCK', JSON.stringify(clock));
await pg.screenshot({path:'/tmp/brief-clock-360.png'});
await (await pg.$('.sim-begin')).tap(); await wait(1200);
const sp=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-speed button')].find(b=>b.textContent.trim().startsWith('4')));
if(sp.asElement()) await sp.asElement().tap();
const t0=Date.now(); let low=null, vf=null, last=null;
for(let i=0;i<70;i++){
  const v=await pg.evaluate(()=>({map:+document.querySelector('.nm.map span')?.textContent||0, hr:document.querySelector('.nm.hr span')?.textContent, alarm:(document.querySelector('.sim-alarms')?.textContent||'').slice(0,60)}));
  last={wall:+((Date.now()-t0)/1000).toFixed(0), ...v};
  if(low===null && v.map>0 && v.map<45) low=last;
  if(v.hr==='—'||v.map===0){ vf=last; break; }
  await wait(1800);
}
console.log('LOW', JSON.stringify(low), 'ARREST', JSON.stringify(vf));
if(vf){ await pg.screenshot({path:'/tmp/arrest-360.png'});
  const db=await pg.evaluateHandle(()=>[...document.querySelectorAll('button')].find(b=>/Debrief/i.test(b.textContent)));
  if(db.asElement()){ await db.asElement().tap(); await wait(900);
    const txt=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-contract')].map(x=>x.textContent.replace(/\s+/g,' ').trim());return {lead:document.querySelector('.sim-lead')?.textContent.replace(/\s+/g,' ').trim(), contracts:c, verdict:[...document.querySelectorAll('.sim-debrief li')].map(li=>li.textContent.replace(/\s+/g,' ').trim().slice(0,90))}});
    console.log('DEBRIEF', JSON.stringify(txt,null,1).slice(0,1600));
    await pg.screenshot({path:'/tmp/debrief-360.png',fullPage:false});
  } else console.log('NO DEBRIEF BUTTON');
}
await b.close(); srv.close();
