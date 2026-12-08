import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4908);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4908/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1200);
await (await pg.$('.sim-cabtab')).tap(); await wait(900);
const give = await pg.evaluateHandle(()=>document.querySelectorAll('.sim-cell')[0].querySelector('.sim-give'));
await give.asElement().tap(); await wait(700);
const geo = await pg.evaluate(()=>{
  const shelf=document.querySelector('.sim-shelf').getBoundingClientRect();
  const cell=document.querySelectorAll('.sim-cell')[0];
  const dests=[...cell.querySelectorAll('.sim-dest')].map(d=>{const r=d.getBoundingClientRect();return {t:d.textContent.trim(),top:Math.round(r.top),bottom:Math.round(r.bottom),inside:r.bottom<=shelf.bottom+0.5&&r.top>=shelf.top-0.5}});
  const name=cell.querySelector('.sim-item-t b').getBoundingClientRect();
  const cats=document.querySelector('.sim-cats-wrap').getBoundingClientRect();
  return {shelf:{top:Math.round(shelf.top),bottom:Math.round(shelf.bottom)}, dests, nameTop:Math.round(name.top), catsBottom:Math.round(cats.bottom), nameVisible:name.top>=cats.bottom-1, fade:document.querySelector('.sim-cats-wrap')?.getAttribute('data-fade')};
});
console.log('GEO', JSON.stringify(geo));
await pg.screenshot({path:'/tmp/d-open.png'});
/* try to break it: the button path must hit the same guard the drag does */
const say1 = await pg.evaluate(()=>{const d=[...document.querySelectorAll('.sim-dest')].find(x=>/Channel A/.test(x.textContent)); if(d) d.click(); return document.body.innerText.match(/No access[^\n]*/)?.[0] || null});
await wait(600);
const after = await pg.evaluate(()=>({say:document.body.innerText.match(/No access[^\n]*/)?.[0]||null, destsStillOpen:!!document.querySelector('.sim-dest')}));
console.log('BREAK-TEST channel without access ->', JSON.stringify({say1, after}));
await b.close(); srv.close();
