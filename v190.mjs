import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4601);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[];
async function page(track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message));
  await pg.setViewport({width:1280,height:900});
  await pg.goto('http://localhost:4601/#/',{waitUntil:'domcontentloaded',timeout:60000}); await wait(1200);
  await pg.evaluate(t=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));},track);
  await pg.reload({waitUntil:'domcontentloaded',timeout:60000}); await wait(2500);
  return pg;
}
for (const t of ['gulf','nclex']) {
  const pg=await page(t);
  console.log(t,'HOME', await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent));
  await pg.goto('http://localhost:4601/?a=1#/learn',{waitUntil:'domcontentloaded'}); await wait(1800);
  const secs=await pg.evaluate(()=>[...document.querySelectorAll('.grid-t .topic')].map(x=>({tag:x.querySelector('.tag')?.textContent, name:x.querySelector('h3')?.textContent})));
  console.log(t,'STUDY', JSON.stringify(secs));
  await pg.goto('http://localhost:4601/?a=2#/practice/all',{waitUntil:'domcontentloaded'}); await wait(1800);
  console.log(t,'PRACTICE head', await pg.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,220)));
  await pg.goto('http://localhost:4601/?a=3#/cases',{waitUntil:'domcontentloaded'}); await wait(2000);
  const cards=await pg.evaluate(()=>[...document.querySelectorAll('.case-card, .case, .grid-t .topic')].map(x=>x.textContent.replace(/\s+/g,' ').slice(0,60)));
  console.log(t,'CASES n=',cards.length);
  console.log(t,'CASE titles', JSON.stringify(cards.slice(0,6)));
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,3)));
await b.close(); srv.close();
