import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4455);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4455/#/',{waitUntil:'load'}); await wait(2500);
console.log('OVERLAYS', JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>1000&&r.height>300&&(s.position==='fixed'||s.position==='absolute')&&s.display!=='none'&&s.visibility!=='hidden';}).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,30),z:getComputedStyle(e).zIndex,pe:getComputedStyle(e).pointerEvents,op:getComputedStyle(e).opacity})).slice(0,10))));
await pg.evaluate(()=>{
  window.__l=[];
  const sel=['document','#root','.app','header.top','.top-in','.track-switch'];
  const get=s=>s==='document'?document:document.querySelector(s);
  sel.forEach(s=>{const el=get(s); if(!el) return; el.addEventListener('click',e=>window.__l.push('C:'+s),true); el.addEventListener('click',e=>window.__l.push('B:'+s),false);});
  const btn=document.querySelectorAll('.track-switch button')[1]; btn.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));
});
await wait(600);
console.log('ORDER', JSON.stringify(await pg.evaluate(()=>window.__l)));
await pg.evaluate(()=>{window.__l=[]; const btn=document.querySelector('.hero-actions .btn.p'); btn.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));});
await wait(800);
console.log('HERO_ORDER', JSON.stringify(await pg.evaluate(()=>window.__l)), 'overlay', await pg.evaluate(()=>!!document.querySelector('.ng-overlay')));
await b.close(); srv.close();
