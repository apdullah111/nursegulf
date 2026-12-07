import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4480);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/gate2/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const open=(pg)=>pg.evaluate(()=>{const o=document.querySelector('.ng-overlay'); return !!o && !o.hidden;});
async function fresh(w,h){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4480/#/',{waitUntil:'load'}); await wait(1500);
  await pg.evaluate(()=>localStorage.clear());
  await pg.reload({waitUntil:'load'}); await wait(2500);
  return pg;
}
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await fresh(w,h);
  // 1. every nav item navigates, nothing intercepts
  const navs=await pg.evaluate(()=>[...document.querySelectorAll('.nav-d button, .tabbar button')].map(x=>x.textContent.trim()).filter(t=>t&&!/More/i.test(t)));
  const results=[];
  for (const label of ['Study','Practice','Mistakes','Progress','Jobs','Scholarships','Courses','Home']) {
    const hit=await pg.evaluate((l)=>{const b=[...document.querySelectorAll('.nav-d button, .tabbar button, .more-item')].find(x=>x.textContent.trim()===l); if(!b) return 'no-btn'; b.click(); return 'ok';}, label);
    await wait(900);
    results.push(label+':'+hit+':'+await pg.evaluate(()=>location.hash)+':dlg'+await open(pg));
  }
  console.log(tag,'NAV',JSON.stringify(results));
  // 2. track switch
  await pg.evaluate(()=>{location.hash='#/';}); await wait(900);
  const sw=await pg.evaluate(()=>{const b=document.querySelectorAll('.track-switch button'); const t=b.length>1?b[1]:null; if(!t) return 'no-switch'; t.click(); return 'ok';});
  await wait(900);
  console.log(tag,'TRACK',sw,await pg.evaluate(()=>document.querySelector('.eyebrow')?.textContent),'dlg',await open(pg));
  await pg.screenshot({path:out+'track-'+tag+'.png'});
  // 3. gated actions
  await pg.evaluate(()=>{const o=document.querySelector('.ng-overlay'); if(o&&!o.hidden){const x=o.querySelector('.ng-x, [aria-label*=Close]'); x&&x.click();}});
  await wait(500);
  const gate=async(label,fn)=>{const r=await pg.evaluate(fn); await wait(900); const d=await open(pg); console.log(tag,'GATE',label,r,'dialog',d); if(d){await pg.evaluate(()=>{const o=document.querySelector('.ng-overlay'); const x=o&&o.querySelector('.ng-x, [aria-label*=Close]'); x&&x.click();}); await wait(600);} return d;};
  await gate('Start practising',()=>{const b=document.querySelector('.hero-actions .btn.p'); if(!b) return 'no'; b.click(); return 'ok';});
  await pg.screenshot({path:out+'dialog-'+tag+'.png'});
  await gate('Mock card Start',()=>{const b=[...document.querySelectorAll('.topic button')].find(x=>/^Start$/.test(x.textContent.trim())); if(!b) return 'no'; b.click(); return 'ok';});
  await gate('Study section',()=>{location.hash='#/learn'; return 'nav';});
  await wait(900);
  await gate('Practise this section',()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this section/i.test(x.textContent||'')); if(!b) return 'no'; b.click(); return 'ok';});
  await gate('Practise this case',()=>{location.hash='#/cases'; return 'nav';});
  await wait(1000);
  await pg.evaluate(()=>{const c=document.querySelector('.topic'); c&&c.click();}); await wait(900);
  await gate('case start',()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); if(!b) return 'no'; b.click(); return 'ok';});
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
