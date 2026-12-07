import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4492);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/gate3/'; const errs=[];
const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,60));});
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4492/#/',{waitUntil:'load'}); await wait(1500);
await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
await pg.goto('http://localhost:4492/?g=1#/mock',{waitUntil:'load'}); await wait(2200);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Full simulation/i.test(x.textContent||'')); const b=c&&c.querySelector('button'); b&&b.click();});
await wait(2000);
// intro screen -> start
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Start the Test/i.test(x.textContent||'')); b&&b.click();});
await wait(1200);
for (let i=0;i<5;i++){
  await pg.evaluate(()=>{const o=document.querySelector('.sn-opt-box'); o&&o.click();});
  await wait(200);
  await pg.evaluate(()=>{const b=document.querySelector('.sn-btn.next'); b&&b.click();});
  await wait(400);
}
const before=await pg.evaluate(()=>({label:(document.querySelector('.sn-hd-left')||{}).textContent?.replace(/\s+/g,' ').slice(0,60)||'', prog:(document.querySelector('.sn-prog-label')||{}).textContent||'', answers:Object.keys(JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').answers||{}).length}));
console.log('BEFORE',JSON.stringify(before));
await pg.reload({waitUntil:'load'}); await wait(2600);
const after=await pg.evaluate(()=>({shell:!!document.querySelector('.sn-hd'), prog:(document.querySelector('.sn-prog-label')||{}).textContent||'', label:(document.querySelector('.sn-hd-left')||{}).textContent?.replace(/\s+/g,' ').slice(0,60)||'', answers:Object.keys(JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').answers||{}).length, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,80)||''}));
console.log('AFTER_RELOAD',JSON.stringify(after));
await pg.screenshot({path:out+'gulf-resume-d.png'});
console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
