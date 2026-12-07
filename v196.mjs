import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const PORT=Number(process.argv[2]||4821);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]; let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final3/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function open(w,h){
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded'}); await wait(800);
  await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
  await pg.reload({waitUntil:'domcontentloaded'}); await wait(1800);
  return pg;
}
{
  const pg=await open(1280,900);
  await pg.goto(`http://localhost:${PORT}/?a#/pathways`,{waitUntil:'domcontentloaded'}); await wait(1000);
  await pg.screenshot({path:out+'pw-hub-d.png'});
  await pg.goto(`http://localhost:${PORT}/?b#/pathway/india`,{waitUntil:'domcontentloaded'}); await wait(1200);
  for (const [id,name] of [['before','pw-india-d-before'],['gaps','pw-india-d-gaps'],['exam-delhi','pw-india-d-exam']]) {
    await pg.evaluate((id)=>{document.getElementById(id)?.scrollIntoView({block:'start'});}, id);
    await wait(500);
    await pg.screenshot({path:out+name+'.png'});
  }
  await pg.close();
}
{
  const pg=await open(390,844);
  await pg.goto(`http://localhost:${PORT}/?c#/pathways`,{waitUntil:'domcontentloaded'}); await wait(1000);
  await pg.screenshot({path:out+'pw-hub-m.png'});
  await pg.goto(`http://localhost:${PORT}/?d#/pathway/india`,{waitUntil:'domcontentloaded'}); await wait(1200);
  await pg.evaluate(()=>{document.getElementById('before')?.scrollIntoView({block:'start'});}); await wait(500);
  await pg.screenshot({path:out+'pw-india-m-before.png'});
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,3)));
await b.close(); srv.close();
