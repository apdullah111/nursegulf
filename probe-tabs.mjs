import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5097);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5097/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1100);
await (await pg.$('.sim-cabtab')).tap(); await wait(800);
const cats=await pg.evaluate(()=>{const w=document.querySelector('.sim-cats-wrap'); const r=document.querySelector('.sim-cats'); const wr=w.getBoundingClientRect();
  const bs=[...document.querySelectorAll('.sim-cats button')];
  return {strip:{client:r.clientWidth, scroll:r.scrollWidth}, wrap:{w:Math.round(wr.width)},
    chips:bs.map(x=>{const q=x.getBoundingClientRect(); return {t:x.textContent.trim().slice(0,26), l:Math.round(q.left), r:Math.round(q.right), h:Math.round(q.height), fully:q.left>=wr.left-1&&q.right<=wr.right+1&&q.top>=0&&q.bottom<=innerHeight}}),
    allVisible: bs.every(x=>{const q=x.getBoundingClientRect(); return q.left>=wr.left-1&&q.right<=wr.right+1&&q.bottom<=innerHeight&&q.height>0}),
    itemsTop:Math.round(document.querySelector('.sim-items').getBoundingClientRect().top),
    itemsBox:Math.round(document.querySelector('.sim-items').getBoundingClientRect().height)}});
console.log('CATS',JSON.stringify(cats));
await pg.screenshot({path:'/tmp/tabs-grid.png'});
// the cannula, reached by the tab that is now visible, not by search: the harder route
const tabTap=await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(x=>/Lines and access/i.test(x.textContent)); if(!t) return null; const r=t.getBoundingClientRect(); return {top:Math.round(r.top),bottom:Math.round(r.bottom),inView:r.top>=0&&r.bottom<=innerHeight}});
console.log('TAB',JSON.stringify(tabTap));
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/Lines and access/i.test(x.textContent)).click()}); await wait(600);
const cells=await pg.evaluate(()=>[...document.querySelectorAll('.sim-cell')].map(c=>{const r=c.getBoundingClientRect(); return {t:c.textContent.replace(/\s+/g,' ').trim().slice(0,40), top:Math.round(r.top), bottom:Math.round(r.bottom)}}));
console.log('CELLS',JSON.stringify(cells));
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Peripheral cannula/i.test(x.textContent)); c.querySelector('.sim-give').click()}); await wait(1000);
const dest=await pg.evaluate(()=>{const d=document.querySelector('.sim-dests'); const r=d.getBoundingClientRect(); const bs=[...d.querySelectorAll('button')].map(b=>{const q=b.getBoundingClientRect(); return {t:b.textContent.trim(), top:Math.round(q.top), bottom:Math.round(q.bottom), fully:q.top>=0&&q.bottom<=innerHeight}}); return {row:{top:Math.round(r.top),bottom:Math.round(r.bottom)}, fully:r.top>=0&&r.bottom<=innerHeight, buttons:bs}});
console.log('DEST',JSON.stringify(dest));
await pg.screenshot({path:'/tmp/tabs-dest.png'});
await pg.evaluate(()=>{const d=document.querySelector('.sim-dests'); [...d.querySelectorAll('button')].find(b=>/back of the hand/i.test(b.textContent)).click()}); await wait(800);
const st=await pg.evaluate(()=>{const t=document.body.innerText; return {sited:/Cannula sited in the back of the hand\. Access is in\./.test(t)}});
console.log('SITED',JSON.stringify(st));
await pg.screenshot({path:'/tmp/tabs-done.png'});
await b.close(); srv.close(); process.exit(0);
