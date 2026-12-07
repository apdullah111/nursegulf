import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4474);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final1/';
const errs=[];
const bypass=()=>{const o=document.addEventListener.bind(document);document.addEventListener=function(t,fn,x){if(t==='click'&&fn&&fn.name==='gate')return;return o(t,fn,x);};};
const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message));
await pg.setViewport({width:1280,height:900});
await pg.evaluateOnNewDocument(bypass);
await pg.goto('http://localhost:4474/#/',{waitUntil:'load'}); await wait(2000);
await pg.evaluate(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
await pg.goto('http://localhost:4474/?k=1#/cases',{waitUntil:'load'}); await wait(2000);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent==='Postpartum haemorrhage after vaginal birth'); c&&c.click();});
await wait(900);
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); b&&b.click();});
await wait(1600);
for (let i=0;i<6;i++){
  const picked=await pg.evaluate(()=>{
    const li=document.querySelector('.ex-main .iv-opts li');
    if(!li) return 'no-li';
    const inp=li.querySelector('input');
    if(inp){ inp.click(); return 'input'; }
    li.click(); return 'li';
  });
  await wait(350);
  const counter=await pg.evaluate(()=>(document.querySelector('.ex-nav .ex-part')||{}).textContent||'');
  const lbl=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!b) return 'none'; const t=b.textContent.trim(); b.click(); return t;});
  await wait(650);
  console.log('SCREEN',i+1,picked,'| counter',counter,'| btn',lbl);
  if (/Submit/i.test(lbl)) { await wait(400); await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();}); await wait(1700); break; }
}
const res=await pg.evaluate(()=>document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,120));
console.log('RESULT',res);
await pg.screenshot({path:out+'case-scored-d.png'});
console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
