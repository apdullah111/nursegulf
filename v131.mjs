import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4471);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const bypass=()=>{const o=document.addEventListener.bind(document);document.addEventListener=function(t,fn,x){if(t==='click'&&fn&&fn.name==='gate')return;return o(t,fn,x);};};
const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,80));});
await pg.setViewport({width:1280,height:900});
await pg.evaluateOnNewDocument(bypass);
await pg.goto('http://localhost:4471/#/',{waitUntil:'load'}); await wait(2200);
await pg.evaluate(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
await pg.goto('http://localhost:4471/?c=1#/cases',{waitUntil:'load'}); await wait(2200);
const titles=await pg.evaluate(()=>[...document.querySelectorAll('.topic h3')].map(h=>h.textContent));
console.log('LIB', titles.length, JSON.stringify(titles.slice(0,3)));
const names=['Postpartum haemorrhage after vaginal birth','Delirium after hip surgery','Severe dehydration in a toddler','New ileostomy with dehydration'];
for (const nm of names) {
  await pg.goto('http://localhost:4471/?c='+encodeURIComponent(nm)+'#/cases',{waitUntil:'load'}); await wait(1800);
  const open=await pg.evaluate((nm)=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent===nm); if(!c) return 'no-row'; c.click(); return 'ok';},nm);
  await wait(1000);
  const start=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); if(!b) return 'no-btn'; b.click(); return 'ok';});
  await wait(1500);
  const b0=await pg.evaluate(()=>(document.querySelector('.ex-badge')||{}).textContent||'');
  if (nm===names[0]) await pg.screenshot({path:out+'case-runner-d.png'});
  let steps=0, submitted=false;
  for (let i=0;i<8;i++){
    const ok=await pg.evaluate(()=>{const o=document.querySelector('.ex-main .iv-opts li, .ex-main .iv-opts label, .ex-main .iv-opts .iv-opt'); if(!o) return false; o.click(); return true;});
    await wait(300);
    const label=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!b) return 'none'; const t=b.textContent.trim(); b.click(); return t;});
    await wait(600); steps++;
    if (/Submit/i.test(label)) {
      await wait(400);
      await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish|Submit exam)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();});
      await wait(1600); submitted=true; break;
    }
  }
  const res=await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent||'', body:document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,200)||''}));
  console.log('CASE',nm,'| open',open,'start',start,'| badge',b0,'| clicks',steps,'submitted',submitted,'| result',JSON.stringify(res).slice(0,200));
  if (nm===names[3]) await pg.screenshot({path:out+'case-result-d.png'});
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
