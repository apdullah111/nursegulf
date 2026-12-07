import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=Number(process.argv[2]||4891);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return; if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const H=`http://localhost:${PORT}/nursegulf`;
const errs=[];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(tag+':'+e.message));
  await pg.goto(`${H}/`,{waitUntil:'domcontentloaded'}); await wait(900);
  await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
  await pg.goto(`${H}/cases`,{waitUntil:'domcontentloaded'}); await wait(2200);
  await pg.evaluate(()=>{document.querySelectorAll('.grid-t .topic')[4]?.click();}); await wait(500);
  await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); if(bt) bt.click();});
  await wait(1800);
  const inExam = await pg.evaluate(()=>({badge:(document.querySelector('.ex-badge')||{}).textContent||null, shell:!!document.querySelector('.ex-shell,.ex-main'), path:location.pathname}));
  await pg.goBack(); await wait(1500);
  const afterBack = await pg.evaluate(()=>({path:location.pathname, stillExam:!!document.querySelector('.ex-shell,.ex-main'), ask:[...document.querySelectorAll('button')].some(x=>/resume/i.test(x.textContent||'')), body:(document.body.innerText||'').replace(/\s+/g,' ').slice(0,90)}));
  await pg.screenshot({path:`/downloads/final3/backguard-${tag}.png`});
  await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button')].find(x=>/resume/i.test(x.textContent||'')); if(bt) bt.click();});
  await wait(2600);
  const resumed = await pg.evaluate(()=>({path:location.pathname, shell:!!document.querySelector('.ex-shell,.ex-main'), badge:(document.querySelector('.ex-badge')||{}).textContent||null}));
  await pg.screenshot({path:`/downloads/final3/resumed-${tag}.png`});
  // a saved exam must come back after a reload, from the path the guard left behind
  await pg.reload({waitUntil:'domcontentloaded'}); await wait(2600);
  const reloaded = await pg.evaluate(()=>({path:location.pathname, shell:!!document.querySelector('.ex-shell,.ex-main'), badge:(document.querySelector('.ex-badge')||{}).textContent||null}));
  console.log(tag, JSON.stringify({inExam, afterBack, resumed, reloaded}));
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
