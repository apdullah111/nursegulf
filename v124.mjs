import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
function serve(root,port){const s=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join(root,u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(port);return s;}
const s1=serve('dist-variant',4460), s2=serve('dist',4461);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/gate-variant/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const bypass=()=>{const orig=document.addEventListener.bind(document);document.addEventListener=function(t,fn,o){if(t==='click'&&fn&&fn.name==='gate')return;return orig(t,fn,o);};};
async function variant(w,h,tag){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(tag+' '+e.message));
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4460/#/',{waitUntil:'load'}); await wait(2500);
  await pg.evaluate(()=>localStorage.clear());
  await pg.reload({waitUntil:'load'}); await wait(2400);
  // 1. nav stays free
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.nav-d button, .tabbar button')].find(x=>/^Practice$/i.test(x.textContent.trim())); b&&b.click();});
  await wait(1200);
  console.log(tag,'NAV_FREE hash', await pg.evaluate(()=>location.hash), 'overlay', await pg.evaluate(()=>!!document.querySelector('.ng-overlay[data-open], .ng-overlay:not([hidden])')));
  // 2. track switch stays free
  await pg.evaluate(()=>{location.hash='#/';});
  await wait(1200);
  const sw=await pg.evaluate(()=>{const b=document.querySelectorAll('.track-switch button')[1]; if(!b) return 'no-switch'; b.click(); return 'clicked';});
  await wait(1000);
  console.log(tag,'TRACK_FREE',sw,'eyebrow', await pg.evaluate(()=>document.querySelector('.eyebrow')?.textContent), 'overlay', await pg.evaluate(()=>!!document.querySelector('.ng-overlay:not([hidden])')));
  await pg.screenshot({path:out+'variant-'+tag+'-browse.png'});
  // 3. start practising still gated
  await pg.evaluate(()=>{const b=document.querySelector('.hero-actions .btn.p'); b&&b.click();});
  await wait(1200);
  console.log(tag,'GATE_ON_START overlay', await pg.evaluate(()=>!!document.querySelector('.ng-overlay:not([hidden])')), 'title', await pg.evaluate(()=>document.querySelector('.ng-card h2, .ng-card h3')?.textContent||''));
  await pg.screenshot({path:out+'variant-'+tag+'-gate.png'});
  await pg.close();
}
async function exitfix(w,h,tag){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(tag+' '+e.message));
  await pg.setViewport({width:w,height:h});
  await pg.evaluateOnNewDocument(bypass);
  await pg.goto('http://localhost:4461/#/',{waitUntil:'load'}); await wait(2400);
  await pg.evaluate(()=>{localStorage.clear();localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));});
  await pg.reload({waitUntil:'load'}); await wait(2500);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Case study set/i.test(x.textContent||'')); c&&c.querySelector('button').click();});
  await wait(1500);
  if(!await pg.evaluate(()=>!!document.querySelector('.ex-badge'))){
    await pg.goto('http://localhost:4461/?q=1#/mock',{waitUntil:'load'}); await wait(2200);
    await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Case study set/i.test(x.textContent||'')); c&&c.querySelector('button').click();});
    await wait(2000);
  }
  const box=await pg.evaluate(()=>{const e=document.querySelector('.ex-exit'); if(!e) return null; const r=e.getBoundingClientRect(); return {right:Math.round(r.right), left:Math.round(r.left), vw:innerWidth, visible:r.right<=innerWidth+1&&r.left>=0, badge:(document.querySelector('.ex-badge')||{}).textContent};});
  console.log(tag,'EXIT', JSON.stringify(box));
  await pg.screenshot({path:'/downloads/case1/exitfix-'+tag+'.png'});
  await pg.close();
}
await variant(1280,900,'d');
await variant(390,844,'m');
await exitfix(390,844,'m');
await exitfix(1280,900,'d');
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); s1.close(); s2.close();
