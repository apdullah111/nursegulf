import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.xml':'application/xml','.txt':'text/plain','.woff2':'font/woff2','.png':'image/png'};
const PORT=Number(process.argv[2]||4881);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  let p=path.join('dist', u==='/'?'index.html':u);
  const send=(file)=>{try{r.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');r.end(fs.readFileSync(file));return true}catch{return false}};
  // GitHub Pages behaviour: a path with no file is served 404.html (which is the app shell here)
  if (send(p)) return;
  if (send(path.join('dist','404.html'))) return;
  if (send(path.join('dist','index.html'))) return;
  r.statusCode=404; r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const H=`http://localhost:${PORT}`;
const errs=[];
const routes=[['','home'],['pathways','hub'],['pathway/egypt','egypt'],['pathway/snle','snle'],['pathway/nclex','nclex'],['pathway/india','india'],['practice/all','practice'],['mock','mock']];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(tag+':'+e.message));
  await pg.goto(`${H}/nursegulf/`,{waitUntil:'domcontentloaded'}); await wait(900);
  await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
  for (const [r,label] of routes) {
    await pg.goto(`${H}/nursegulf/${r}`,{waitUntil:'domcontentloaded'}); await wait(900);
    const info = await pg.evaluate(()=>({path:location.pathname, h1:(document.querySelector('h1')||{}).textContent?.slice(0,44), title:document.title.slice(0,40)}));
    console.log(tag, label.padEnd(9), JSON.stringify(info));
  }
  // legacy fragment must land on the real path
  await pg.goto(`${H}/nursegulf/#/pathway/india`,{waitUntil:'domcontentloaded'}); await wait(1100);
  console.log(tag, 'legacy  ', JSON.stringify(await pg.evaluate(()=>({path:location.pathname, hash:location.hash, h1:(document.querySelector('h1')||{}).textContent?.slice(0,30)}))));
  // back button inside a live exam
  await pg.goto(`${H}/nursegulf/mock`,{waitUntil:'domcontentloaded'}); await wait(2500);
  await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button')].find(x=>/^\s*Start\s*$/.test(x.textContent||'')); if(bt) bt.click();});
  await wait(1600);
  const inExam = await pg.evaluate(()=>({shell:!!document.querySelector('.ex-shell,.ex-main'), q:(document.querySelector('.ex-badge')||{}).textContent}));
  await pg.goBack(); await wait(1200);
  const afterBack = await pg.evaluate(()=>({path:location.pathname, ask:!!document.querySelector('button') && [...document.querySelectorAll('button')].some(x=>/resume/i.test(x.textContent||'')), shell:!!document.querySelector('.ex-shell,.ex-main')}));
  console.log(tag, 'exam    ', JSON.stringify({inExam, afterBack}));
  // resume a saved exam
  await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button')].find(x=>/resume/i.test(x.textContent||'')); if(bt) bt.click();});
  await wait(2000);
  console.log(tag, 'resume  ', JSON.stringify(await pg.evaluate(()=>({path:location.pathname, shell:!!document.querySelector('.ex-shell,.ex-main'), q:(document.querySelector('.ex-badge')||{}).textContent}))));
  await pg.close();
}
console.log('ERRORS', JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
