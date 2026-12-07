import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4447);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/case1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function run(w,h,tag){
  const pg=await b.newPage();
  pg.on('pageerror',e=>errs.push(tag+' pageerror:'+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(tag+' console:'+m.text());});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4447/#/',{waitUntil:'load'}); await wait(2200);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/NCLEX/i.test(x.textContent||'')); if(b) b.click();});
  await wait(1000);
  await pg.goto('http://localhost:4447/#/mock',{waitUntil:'load'}); await wait(1800);
  const cards=await pg.evaluate(()=>[...document.querySelectorAll('.topic')].map(c=>({t:c.querySelector('h3')?.textContent, meta:c.querySelector('.tag')?.textContent, btn:!!c.querySelector('button')})));
  console.log(tag,'CARDS',JSON.stringify(cards));
  const clicked=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Case study set/i.test(x.textContent||'')); if(!c) return 'no-card'; const btn=c.querySelector('button'); if(!btn||btn.disabled) return 'disabled'; btn.click(); return 'ok';});
  console.log(tag,'CLICK',clicked);
  await wait(1800);
  const info=await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', exhibits:(document.querySelector('.exhibits')||{}).textContent?.slice(0,120)||'', stem:(document.querySelector('.ex-stem, .ex-body, main')||{}).textContent?.slice(0,160)||'', hasShell:!!document.querySelector('.ex-badge')}));
  console.log(tag,'SHELL',JSON.stringify(info));
  await pg.screenshot({path:out+'runner-'+tag+'.png'});
  // answer + advance one screen
  const adv=await pg.evaluate(()=>{const o=document.querySelector('.ex-opt, .opt, label input, .opt-row'); if(o){ (o.tagName==='INPUT'?o:o.querySelector('input')||o).click?.(); } return !!o;});
  await wait(600);
  await pg.screenshot({path:out+'runner-'+tag+'-answered.png'});
  const next=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Next|Submit|Finish/i.test(x.textContent||'')); if(b){b.click(); return b.textContent.trim();} return 'none';});
  await wait(1200);
  const after=await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||'', hasShell:!!document.querySelector('.ex-badge')}));
  console.log(tag,'ADVANCE',adv,next,JSON.stringify(after));
  await pg.screenshot({path:out+'runner-'+tag+'-next.png'});
  await pg.close();
}
await run(1280,900,'d');
await run(390,844,'m');
console.log('ERRORS',JSON.stringify(errs.slice(0,8)));
await b.close(); srv.close();
