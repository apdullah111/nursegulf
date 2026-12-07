import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4473);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const bypass=()=>{const o=document.addEventListener.bind(document);document.addEventListener=function(t,fn,x){if(t==='click'&&fn&&fn.name==='gate')return;return o(t,fn,x);};};
async function page(w,h,track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.evaluateOnNewDocument(bypass);
  await pg.goto('http://localhost:4473/#/',{waitUntil:'load'}); await wait(2000);
  await pg.evaluate(t=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');},track);
  await pg.reload({waitUntil:'load'}); await wait(2200);
  return pg;
}
// A. matrix and highlight on a phone: no horizontal scroll
{
  const pg=await page(390,844,'nclex');
  for (const [t,id] of [['matrix','nclex-0008'],['highlight','nclex-0746']]) {
    await pg.goto('http://localhost:4473/?item='+id+'#/practice/all',{waitUntil:'load'}); await wait(2200);
    const info=await pg.evaluate(()=>({stem:(document.querySelector('.iv-stem')||{}).textContent?.slice(0,50)||'', hasMatrix:!!document.querySelector('.iv-matrix, .matrix, table'), hasHl:!!document.querySelector('.iv-hl'), sw:document.documentElement.scrollWidth, iw:innerWidth, over:document.documentElement.scrollWidth>innerWidth+1}));
    console.log('PHONE',t,id,JSON.stringify(info));
    await pg.screenshot({path:out+'phone-'+t+'.png', fullPage:false});
  }
  await pg.close();
}
// B. SATA partial credit with plus/minus
{
  const pg=await page(1280,900,'nclex');
  await pg.goto('http://localhost:4473/?item=nclex-0501#/practice/all',{waitUntil:'load'}); await wait(2200);
  const pre=await pg.evaluate(()=>({rules:[...document.querySelectorAll('.rule button, .rules button, button')].map(b=>b.textContent.trim()).filter(t=>/credit|nothing/i.test(t)), marks:[...document.querySelectorAll('.iv-opts li, .iv-opts label')].slice(0,3).map(x=>x.className)}));
  await pg.evaluate(()=>{const o=document.querySelectorAll('.iv-opts li, .iv-opts label'); o[0]&&o[0].click(); o[1]&&o[1].click();});
  await wait(400);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Check answer/i.test(x.textContent||'')); b&&b.click();});
  await wait(1200);
  const post=await pg.evaluate(()=>({summary:(document.querySelector('.sata-sum, .iv-summary')||{}).textContent?.replace(/\s+/g,' ').slice(0,140)||'', plus:document.querySelectorAll('.plus, .mark-plus, .ok').length, minus:document.querySelectorAll('.minus, .mark-minus, .bad').length, body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,180)}));
  console.log('SATA',JSON.stringify(pre).slice(0,200),'|',JSON.stringify(post).slice(0,300));
  await pg.screenshot({path:out+'sata-credit-d.png'});
  await pg.close();
}
// C. scoring discriminates: same case, second option each screen
{
  const pg=await page(1280,900,'nclex');
  await pg.goto('http://localhost:4473/?s=1#/cases',{waitUntil:'load'}); await wait(1800);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent==='Postpartum haemorrhage after vaginal birth'); c&&c.click();});
  await wait(900);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); b&&b.click();});
  await wait(1500);
  for (let i=0;i<6;i++){
    await pg.evaluate((k)=>{const o=document.querySelectorAll('.ex-main .iv-opts li, .ex-main .iv-opts label, .ex-main .iv-opts .iv-opt'); if(o.length) o[Math.min(k,o.length-1)].click();},i%4);
    await wait(300);
    await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); b&&b.click();});
    await wait(600);
    const lbl=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); return b?b.textContent.trim():'';});
    if (/Submit/i.test(lbl)) { await wait(400); await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();}); await wait(1600); break; }
  }
  const res=await pg.evaluate(()=>document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,140));
  console.log('SCORE_VARIED', res);
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
