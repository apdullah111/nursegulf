import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FILES={
  '/courses/index.json':'/tmp/fixture-courses.json',
  '/events/index.json':'/tmp/fixture-events.json',
  '/diplomas/index.json':'/tmp/fixture-diplomas.json',
};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u]));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4370);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4370/#/diplomas',{waitUntil:'networkidle0'}); await wait(1500);
await pg.evaluate(()=>{const cards=[...document.querySelectorAll('.sch-card')]; cards[1].click();}); await wait(800);
console.log('DIP2',JSON.stringify(await pg.evaluate(()=>({h1:document.querySelector('h1')?.innerText,facts:[...document.querySelectorAll('.sch-fact')].map(f=>f.innerText.replace(/\n/g,' ')),link:document.querySelector('.sch-actions a')?.innerText.replace(/\n/g,' ')}))));
await pg.screenshot({path:'/downloads/shots35/diploma-detail2-1280.png'});
await b.close(); srv.close();
