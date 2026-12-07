import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4490);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/gate3/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const dlg=(pg)=>pg.evaluate(()=>{const o=document.querySelector('.ng-overlay'); return !!o && !o.hidden;});
async function fresh(w,h){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4490/#/',{waitUntil:'load'}); await wait(1200);
  await pg.evaluate(()=>localStorage.clear());
  await pg.reload({waitUntil:'load'}); await wait(2500);
  return pg;
}
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await fresh(w,h);
  console.log(tag,'HOME dialog',await dlg(pg));
  await pg.screenshot({path:out+'home-'+tag+'.png'});
  // Start practising -> an item, answered
  await pg.evaluate(()=>{const b=document.querySelector('.hero-actions .btn.p'); b&&b.click();});
  await wait(1600);
  const item=await pg.evaluate(()=>({hash:location.hash, stem:(document.querySelector('.iv-stem')||{}).textContent?.slice(0,40)||'', dialog:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden)}));
  await pg.evaluate(()=>{const li=document.querySelector('.iv-opts li'); const i=li&&li.querySelector('input'); (i||li)?.click();});
  await wait(400);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Check answer/i.test(x.textContent||'')); b&&b.click();});
  await wait(1200);
  const answered=await pg.evaluate(()=>({expl:!!document.querySelector('.iv-expl, .expl, .rationale'), body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,90)}));
  console.log(tag,'PRACTICE',JSON.stringify(item),'answered',JSON.stringify(answered).slice(0,160));
  await pg.screenshot({path:out+'practice-'+tag+'.png'});
  // full quick mock: 20 items
  await pg.goto('http://localhost:4490/?mk=1#/mock',{waitUntil:'load'}); await wait(2000);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Quick mock/i.test(x.textContent||'')); const b=c&&c.querySelector('button'); b&&b.click();});
  await wait(1800);
  let n=0, submitted=false;
  for (let i=0;i<25;i++){
    const ok=await pg.evaluate(()=>{const li=document.querySelector('.ex-main .iv-opts li'); if(!li) return false; const inp=li.querySelector('input'); (inp||li).click(); return true;});
    await wait(160);
    const lbl=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!b) return 'none'; const t=b.textContent.trim(); b.click(); return t;});
    await wait(320); n++;
    if (/Submit/i.test(lbl)) { await wait(500); await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();}); await wait(1800); submitted=true; break; }
  }
  const res=await pg.evaluate(()=>({hash:location.hash, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,110)}));
  console.log(tag,'MOCK screens',n,'submitted',submitted,JSON.stringify(res));
  await pg.screenshot({path:out+'mock-'+tag+'.png'});
  // reload and check the score survives
  await pg.reload({waitUntil:'load'}); await wait(2400);
  const after=await pg.evaluate(()=>({hash:location.hash, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,110)}));
  if (!/score|correct/i.test(after.body)) { await pg.goto('http://localhost:4490/#/results',{waitUntil:'load'}); await wait(2000); }
  const res2=await pg.evaluate(()=>({hash:location.hash, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,140)}));
  console.log(tag,'AFTER RELOAD',JSON.stringify(res2));
  await pg.screenshot({path:out+'mock-reload-'+tag+'.png'});
  // case library opens a set and runs it
  await pg.goto('http://localhost:4490/?cc=1#/cases',{waitUntil:'load'}); await wait(1800);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent==='Postpartum haemorrhage after vaginal birth'); c&&c.click();});
  await wait(1000);
  const caseOpen=await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent||'', start:!!document.querySelector('.btn.p')}));
  await pg.screenshot({path:out+'case-open-'+tag+'.png'});
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); b&&b.click();});
  await wait(1500);
  const runner=await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', dlg:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden)}));
  console.log(tag,'CASE',JSON.stringify(caseOpen),'runner',JSON.stringify(runner));
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
