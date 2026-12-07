import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const PORT=Number(process.argv[2]||4841);
const ROUTE=process.argv[3]||'pathway/egypt';
const NAME=process.argv[4]||'pw-egypt';
const SECTIONS=(process.argv[5]||'').split(',').filter(Boolean);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]; let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final3/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(tag+':'+e.message));
  await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded'}); await wait(800);
  await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
  await pg.reload({waitUntil:'domcontentloaded'}); await wait(1800);
  await pg.goto(`http://localhost:${PORT}/?r=${w}#/${ROUTE}`,{waitUntil:'domcontentloaded'}); await wait(1300);
  await pg.screenshot({path:`${out}${NAME}-${tag}-top.png`});
  console.log(tag, await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent, secs:document.querySelectorAll('.pw-sec').length, steps:document.querySelectorAll('.pw-step').length, h:document.body.scrollHeight})));
  for (const id of SECTIONS) {
    await pg.evaluate((id)=>{document.getElementById(id)?.scrollIntoView({block:'start'});}, id);
    await wait(450);
    await pg.screenshot({path:`${out}${NAME}-${tag}-${id}.png`});
  }
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
