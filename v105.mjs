import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4446);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/bank1/'; fs.mkdirSync(out,{recursive:true});
// sample ids per type
import glob from 'fs';
const files=fs.readdirSync('/tmp/nb/batches').filter(f=>f.endsWith('.json'));
const want={mcq:null,sata:null,cloze:null,highlight:null,matrix:null,bowtie:null,case_study:null};
for (const f of files) { const d=JSON.parse(fs.readFileSync('/tmp/nb/batches/'+f)); for (const it of d.items) { const t=it.item_type; if (want[t]===null) want[t]=it.id; } }
console.log('SAMPLES', JSON.stringify(want));
const pg=await b.newPage();
const errs=[]; pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('console:'+m.text());});
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4446/#/',{waitUntil:'load'}); await wait(2500);
console.log('HOME_NOTE', await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent));
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/NCLEX/i.test(x.textContent||'')); if(b) b.click();});
await wait(1200);
console.log('NCLEX_NOTE', await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent));
for (const [t,id] of Object.entries(want)) {
  if (!id) continue;
  await pg.goto('http://localhost:4446/?item='+id+'#/practice/all',{waitUntil:'load'});
  await wait(2200);
  const info=await pg.evaluate(()=>({stem:(document.querySelector('.iv-stem')||{}).textContent||'', body:(document.querySelector('main')||document.body).textContent.length}));
  console.log('TYPE',t,id,'stem',JSON.stringify((info.stem||'').slice(0,60)));
  await pg.screenshot({path:out+'type-'+t+'.png'});
}
console.log('ERRORS', JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
