import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4470);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const bypass=()=>{const o=document.addEventListener.bind(document);document.addEventListener=function(t,fn,x){if(t==='click'&&fn&&fn.name==='gate')return;return o(t,fn,x);};};
const setTrack=t=>`localStorage.setItem('ng.store.v2',JSON.stringify({track:'${t}',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');`;
async function page(w,h,track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,80));});
  await pg.setViewport({width:w,height:h});
  await pg.evaluateOnNewDocument(bypass);
  await pg.goto('http://localhost:4470/#/',{waitUntil:'load'}); await wait(2200);
  await pg.evaluate(setTrack(track)); await pg.reload({waitUntil:'load'}); await wait(2400);
  return pg;
}
// ---------- A: counts + sections (1280 and 390)
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await page(w,h,'gulf');
  const gulf=await pg.evaluate(()=>({note:document.querySelector('.hero .note')?.textContent, sections:[...document.querySelectorAll('.panel .meta')].map(m=>m.textContent.replace(/\s+/g,' ').trim())}));
  console.log(tag,'GULF',JSON.stringify(gulf));
  await pg.screenshot({path:out+'counts-gulf-'+tag+'.png'});
  await pg.evaluate(()=>localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}})));
  await pg.reload({waitUntil:'load'}); await wait(2400);
  const nclex=await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent);
  await pg.goto('http://localhost:4470/?m=1#/mock',{waitUntil:'load'}); await wait(2200);
  const mock=await pg.evaluate(()=>({ready:document.querySelector('.sec .sub')?.textContent, holds:[...document.querySelectorAll('.sec .sub')].map(x=>x.textContent).find(t=>/bank holds/.test(t))}));
  console.log(tag,'NCLEX',nclex,'MOCK',JSON.stringify(mock));
  await pg.screenshot({path:out+'counts-mock-'+tag+'.png'});
  await pg.close();
}
// ---------- B: four case sets run and score (desktop)
{
  const pg=await page(1280,900,'nclex');
  const names=['Postpartum haemorrhage after vaginal birth','Delirium after hip surgery','Severe dehydration in a toddler','New ileostomy with dehydration'];
  for (const nm of names) {
    await pg.goto('http://localhost:4470/?c='+encodeURIComponent(nm)+'#/cases',{waitUntil:'load'}); await wait(2000);
    const opened=await pg.evaluate((nm)=>{const c=[...document.querySelectorAll('.topic, .case-row, button')].find(x=>x.textContent.trim().startsWith(nm)); if(!c) return 'no-row'; c.click(); return 'ok';}, nm);
    await wait(1200);
    const start=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); if(!b) return 'no-btn'; b.click(); return 'ok';});
    await wait(1600);
    const badge0=await pg.evaluate(()=>(document.querySelector('.ex-badge')||{}).textContent||'');
    let screens=[];
    for (let i=0;i<7;i++){
      const bd=await pg.evaluate(()=>(document.querySelector('.ex-badge')||{}).textContent||'');
      screens.push(bd);
      const picked=await pg.evaluate(()=>{const o=document.querySelector('.ex-main .iv-opts li, .ex-main .iv-opts label, .ex-main .iv-opts .iv-opt'); if(!o) return false; o.click(); return true;});
      await wait(350);
      const next=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!b) return 'none'; const t=b.textContent.trim(); b.click(); return t;});
      await wait(700);
      if (/Submit/i.test(next)) {
        await wait(400);
        await pg.evaluate(()=>{const d=[...document.querySelectorAll('button')].filter(x=>/Submit|Yes|Finish/i.test(x.textContent||'')); const last=d[d.length-1]; if(last) last.click();});
        await wait(1500); break;
      }
      if (/Next/.test(next)===false && /Review/.test(next)) break;
    }
    const res=await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent||'', score:[...document.querySelectorAll('.card, .score, .result')].map(x=>x.textContent.replace(/\s+/g,' ').trim()).slice(0,3)}));
    console.log('CASE',nm,'| open',opened,'start',start,'| badge1',badge0,'| screens',screens.length, screens[0],'->',screens[screens.length-1],'| result',JSON.stringify(res).slice(0,220));
    if (nm===names[0]) await pg.screenshot({path:out+'case-runner-d.png'});
    if (nm===names[3]) await pg.screenshot({path:out+'case-result-d.png'});
  }
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,8)));
await b.close(); srv.close();
