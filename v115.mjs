import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4449);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/case1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function run(w,h,tag){
  const pg=await b.newPage();
  pg.on('pageerror',e=>errs.push(tag+' '+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(tag+' c:'+m.text());});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4449/#/',{waitUntil:'load'});
  await pg.evaluate(()=>localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}})));
  await pg.goto('http://localhost:4449/?t=n#/mock',{waitUntil:'load'}); await wait(2200);
  console.log(tag,'CARDS',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.topic')].map(c=>c.querySelector('h3')?.textContent+' | '+c.querySelector('.tag')?.textContent))));
  const r=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Case study set/i.test(x.textContent||'')); if(!c) return 'no-card'; const btn=c.querySelector('button'); if(!btn||btn.disabled) return 'disabled'; btn.click(); return 'ok';});
  console.log(tag,'CLICK',r); await wait(2000);
  console.log(tag,'SHELL',JSON.stringify(await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', exh:(document.querySelector('.exhibits')||{}).textContent?.replace(/\s+/g,' ').slice(0,140)||'', stem:(document.querySelector('.ex-stem')||{}).textContent?.replace(/\s+/g,' ').slice(0,120)||''}))));
  await pg.screenshot({path:out+'runner-'+tag+'.png'});
  const n=await pg.evaluate(()=>{const o=document.querySelector('.ex-opt input, .ex-opt, .opt input, .opt'); if(o){(o.tagName==='INPUT'?o:(o.querySelector('input')||o)).click();} return !!o;});
  await wait(500);
  const nb=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Next|Submit|Finish|Review/i.test(x.textContent||'')); if(b){b.click(); return b.textContent.trim();} return 'none';});
  await wait(1500);
  console.log(tag,'ADV',n,nb,JSON.stringify(await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', shell:!!document.querySelector('.ex-badge')}))));
  await pg.screenshot({path:out+'runner-'+tag+'-next.png'});
  await pg.close();
}
await run(1280,900,'d');
await run(390,844,'m');
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
