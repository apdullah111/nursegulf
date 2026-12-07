import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4491);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/gate3/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function fresh(w,h,track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4491/#/',{waitUntil:'load'}); await wait(1200);
  await pg.evaluate(t=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));},track);
  await pg.reload({waitUntil:'load'}); await wait(2500);
  return pg;
}
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  // 1. home, no dialog
  let pg=await fresh(w,h,'gulf');
  console.log(tag,'HOME dialog', await pg.evaluate(()=>{const o=document.querySelector('.ng-overlay'); return !!o&&!o.hidden;}));
  await pg.screenshot({path:out+'home-'+tag+'.png'});
  // 2. start practising -> item answered
  await pg.evaluate(()=>{const b=document.querySelector('.hero-actions .btn.p'); b&&b.click();});
  await wait(1600);
  await pg.evaluate(()=>{const li=document.querySelector('.iv-opts li'); const i=li&&li.querySelector('input'); (i||li)?.click();});
  await wait(300);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Check answer/i.test(x.textContent||'')); b&&b.click();});
  await wait(1100);
  console.log(tag,'PRACTICE', await pg.evaluate(()=>document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,70)));
  await pg.screenshot({path:out+'practice-'+tag+'.png'});
  await pg.close();
  // 3. mock on the NCLEX track (same 20-item quick mock, exam shell)
  pg=await fresh(w,h,'nclex');
  await pg.goto('http://localhost:4491/?m=2#/mock',{waitUntil:'load'}); await wait(2000);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Quick mock/i.test(x.textContent||'')); const b=c&&c.querySelector('button'); b&&b.click();});
  await wait(1800);
  let submitted=false, lastBadge='';
  for (let i=0;i<26;i++){
    const badge=await pg.evaluate(()=>(document.querySelector('.ex-badge')||{}).textContent||'');
    lastBadge=badge;
    await pg.evaluate(()=>{const li=document.querySelector('.ex-main .iv-opts li'); if(!li) return; const inp=li.querySelector('input'); (inp||li).click();});
    await wait(140);
    const lbl=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!b) return 'none'; const t=b.textContent.trim(); b.click(); return t;});
    await wait(300);
    if (/Submit/i.test(lbl)) {
      await wait(500);
      await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish|Submit exam)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();});
      await wait(1800); submitted=true; break;
    }
  }
  const res=await pg.evaluate(()=>({hash:location.hash, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,100)}));
  console.log(tag,'MOCK lastBadge',lastBadge,'submitted',submitted,JSON.stringify(res));
  await pg.screenshot({path:out+'mock-'+tag+'.png'});
  // 4. reload, score + review survive
  await pg.reload({waitUntil:'load'}); await wait(2200);
  let after=await pg.evaluate(()=>({hash:location.hash, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,110)}));
  if (!/score|correct/i.test(after.body)) { await pg.goto('http://localhost:4491/#/results',{waitUntil:'load'}); await wait(1800); after=await pg.evaluate(()=>({hash:location.hash, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,140)})); }
  console.log(tag,'RELOAD',JSON.stringify(after));
  await pg.screenshot({path:out+'reload-'+tag+'.png'});
  // 5. case library opens a set
  await pg.evaluate(()=>{localStorage.removeItem('ng.exam.v2');});
  await pg.goto('http://localhost:4491/?c=3#/cases',{waitUntil:'load'}); await wait(1900);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent==='Postpartum haemorrhage after vaginal birth'); c&&c.click();});
  await wait(1000);
  console.log(tag,'CASE', await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent||'', exhibits:document.querySelectorAll('.exhibit').length})));
  await pg.screenshot({path:out+'case-'+tag+'.png'});
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
