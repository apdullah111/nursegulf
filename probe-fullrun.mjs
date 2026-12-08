import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(5105);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5105/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1300);
const acts=()=>pg.evaluate(()=>[...document.querySelectorAll('.l')].map(e=>e.textContent.replace(/\s+/g,' ').trim()));
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sim-speed button')].find(x=>x.textContent.includes('4')); if(b)b.click()});
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
const search=async(q)=>{ await pg.evaluate((q)=>{const i=document.querySelector('input[aria-label="Search the cupboard"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,q); i.dispatchEvent(new Event('input',{bubbles:true}))},q); await wait(550); };
const tapCell=async(re)=>{ const h=await pg.evaluateHandle((re)=>[...document.querySelectorAll('.sim-cell')].find(x=>new RegExp(re,'i').test(x.textContent)).querySelector('.sim-give'),re); await h.tap(); await wait(850); };
const tapDest=async(re)=>{ const h=await pg.evaluateHandle((re)=>[...document.querySelectorAll('.sim-dests button')].find(b=>new RegExp(re,'i').test(b.textContent)),re); const ok=await h.evaluate(e=>!!e); if(!ok){console.log('NODEST',re); return false;} await h.tap(); await wait(900); return true; };
await search('cannula'); await tapCell('Peripheral cannula'); await tapDest('back of the hand');
await search(''); await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Fluids/i.test(x.textContent.trim()))?.click()}); await wait(500);
await tapCell('crystalloid'); await tapDest('hook');
await pg.evaluate(()=>{[...document.querySelectorAll('.sim-cats button')].find(x=>/^Vasopressors/i.test(x.textContent.trim()))?.click()}); await wait(500);
await tapCell('Noradrenaline'); await tapDest('Channel A'); await wait(600);
const go=await pg.evaluate(()=>{const g=[...document.querySelectorAll('.sim-pump-go')].find(x=>/Start/i.test(x.textContent)); if(!g) return {ok:false}; g.click(); return {ok:true}});
console.log('START', JSON.stringify(go));
// close cupboard, play to the end
await (await pg.$('.sim-cabtab')).tap(); await wait(600);
let outcome='none';
for(let i=0;i<25;i++){
  await wait(3000);
  let st;
  try {
    st=await pg.evaluate(()=>{const o=document.querySelector('.sim-outcome'); const v=document.querySelector('.sim-verdict');
      return {outcome:o?o.textContent.replace(/\s+/g,' ').trim().slice(0,140):null, verdict:v?v.textContent.replace(/\s+/g,' ').trim().slice(0,50):null,
      runLasted:(document.body.innerText.match(/Run lasted[^\n]*/)||[''])[0], url:location.pathname}});
  } catch(e){ console.log('DETACHED tick',i,e.message.slice(0,50)); break; }
  console.log('tick',(i+1)*3,JSON.stringify(st));
  if(st.outcome){ outcome=st.outcome; break; }
}
console.log('OUTCOME', outcome);
try{ console.log('ACTS', JSON.stringify(await acts())); }catch(e){ console.log('ACTS detached'); }
await pg.evaluate(()=>{[...document.querySelectorAll('button')].find(x=>/Debrief this run/i.test(x.textContent))?.click()}); await wait(1600);
const d=await pg.evaluate(()=>{const t=document.body.innerText; const i=t.indexOf('What you did'); return {head:t.slice(0,180).replace(/\n+/g,' / '), seg:(i>=0?t.slice(i,i+700):'').replace(/\n+/g,' / '), never:(t.match(/And what you never did:[^\n]*/)||[''])[0]}});
console.log('DEBRIEF', JSON.stringify(d).slice(0,1400));
await pg.screenshot({path:'/downloads/fullrun-end.png'});
await b.close(); srv.close(); process.exit(0);
