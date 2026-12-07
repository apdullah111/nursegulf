import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.xml':'application/xml','.txt':'text/plain','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]; let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4871);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4871/#/',{waitUntil:'domcontentloaded'}); await wait(900);
for (const r of ['home','pathways','pathway/egypt','pathway/snle','pathway/nclex','pathway/india','practice/all','pathway/unknown','home']) {
  await pg.evaluate((r)=>{location.hash='#/'+r;}, r); await wait(500);
  console.log(r.padEnd(18), JSON.stringify(await pg.evaluate(()=>({t:document.title, d:document.querySelector('meta[name=description]')?.getAttribute('content')?.slice(0,60)}))));
}
await b.close(); srv.close();
