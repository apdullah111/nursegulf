import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4456);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/case1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const bypass=()=>{const orig=document.addEventListener.bind(document);document.addEventListener=function(t,fn,o){if(t==='click'&&fn&&fn.name==='gate')return;return orig(t,fn,o);};};
async function run(w,h,tag){
  const pg=await b.newPage();
  pg.on('pageerror',e=>errs.push(tag+' '+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(tag+' c:'+m.text().slice(0,90));});
  await pg.setViewport({width:w,height:h});
  await pg.evaluateOnNewDocument(bypass);
  await pg.goto('http://localhost:4456/#/',{waitUntil:'load'}); await wait(2600);
  const g=await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent);
  await pg.click('.track-switch button:nth-child(2)'); await wait(1200);
  const n=await pg.evaluate(()=>({note:document.querySelector('.hero .note')?.textContent, eyebrow:document.querySelector('.eyebrow')?.textContent, store:localStorage.getItem('ng.store.v2')}));
  console.log(tag,'GULF',g,'| NCLEX',JSON.stringify(n));
  await pg.goto('http://localhost:4456/?x=1#/mock',{waitUntil:'load'}); await wait(2200);
  const cards=await pg.evaluate(()=>[...document.querySelectorAll('.topic')].map(c=>c.querySelector('h3')?.textContent+' | '+c.querySelector('.tag')?.textContent));
  console.log(tag,'CARDS',JSON.stringify(cards));
  const click=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Case study set/i.test(x.textContent||'')); if(!c)return 'no-card'; const btn=c.querySelector('button'); if(!btn||btn.disabled)return 'disabled'; btn.click(); return 'ok';});
  console.log(tag,'CLICK',click); await wait(2500);
  const shell=await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', exh:(document.querySelector('.exhibits')||{}).textContent?.replace(/\s+/g,' ').slice(0,150)||'', stem:(document.querySelector('.ex-stem')||{}).textContent?.replace(/\s+/g,' ').slice(0,130)||''}));
  console.log(tag,'SHELL',JSON.stringify(shell));
  await pg.screenshot({path:out+'runner-'+tag+'.png'});
  // answer and advance
  const pick=await pg.evaluate(()=>{const o=document.querySelector('.ex-opt, .opt-row, .opt'); if(!o) return 'no-opt'; const inp=o.querySelector('input'); (inp||o).click(); return 'ok';});
  await wait(600);
  const nb=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Next|Submit|Finish|Review/i.test(x.textContent||'')); if(b){b.click(); return b.textContent.trim();} return 'none';});
  await wait(1800);
  const after=await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', stem:(document.querySelector('.ex-stem')||{}).textContent?.replace(/\s+/g,' ').slice(0,80)||''}));
  console.log(tag,'ADV',pick,nb,JSON.stringify(after));
  await pg.screenshot({path:out+'runner-'+tag+'-next.png'});
  await pg.close();
}
await run(1280,900,'d');
await run(390,844,'m');
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
