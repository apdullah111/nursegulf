import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=Number(process.argv[2]||4861), ROUTE=process.argv[3], NAME=process.argv[4], TEXT=process.argv[5];
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]; let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for (const [w,h,tag] of [[390,844,'m'],[1280,900,'d']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded'}); await wait(700);
  await pg.goto(`http://localhost:${PORT}/?r=${w}#/${ROUTE}`,{waitUntil:'domcontentloaded'}); await wait(1200);
  const found = await pg.evaluate((t)=>{
    const el=[...document.querySelectorAll('h3,h2,div,table')].find(e=>e.textContent.trim().startsWith(t));
    if(!el) return 'notfound';
    el.scrollIntoView({block:'start'}); window.scrollBy(0,-70);
    const tb=document.querySelector('table'); const rect=tb?.getBoundingClientRect();
    return JSON.stringify({scrollW:document.documentElement.scrollWidth, clientW:document.documentElement.clientWidth, tableW:rect?Math.round(rect.width):null});
  }, TEXT);
  await wait(400);
  await pg.screenshot({path:`/downloads/final3/${NAME}-${tag}.png`});
  console.log(tag, found);
  await pg.close();
}
await b.close(); srv.close();
