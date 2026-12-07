import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const PORT=Number(process.argv[2]||4801);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]; let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final3/'; fs.mkdirSync(out,{recursive:true});
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded'}); await wait(900);
  await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
  await pg.reload({waitUntil:'domcontentloaded'}); await wait(2000);
  await pg.goto(`http://localhost:${PORT}/?v=${w}#/cases`,{waitUntil:'domcontentloaded'}); await wait(1400);
  await pg.evaluate(()=>{document.querySelectorAll('.grid-t .topic')[4].click();}); await wait(400);
  await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); bt.click();});
  await wait(1400);
  await pg.screenshot({path:`${out}examshell-${tag}.png`});
  console.log(tag, await pg.evaluate(()=>({mode:(document.querySelector('.ex-mode')||{}).textContent, badge:(document.querySelector('.ex-badge')||{}).textContent})));
  await pg.close();
}
await b.close(); srv.close();
