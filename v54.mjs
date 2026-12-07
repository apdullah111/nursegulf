import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4340);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots27/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:1280,height:1000});
for (const [name,hash] of [['home','#/'],['study','#/learn'],['progress','#/progress'],['scholarships','#/scholarships']]){
  await pg.goto('http://localhost:4340/'+hash,{waitUntil:'networkidle0'}); await wait(1000);
  console.log(name, JSON.stringify(await pg.evaluate(()=>({notes:[...document.querySelectorAll('main .note')].map(n=>n.innerText.slice(0,50)),subs:[...document.querySelectorAll('main .sub')].map(n=>n.innerText.slice(0,70))}))));
  await pg.screenshot({path:out+name+'-1280.png'});
}
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4340/?r=1#/',{waitUntil:'networkidle0'}); await wait(1000);
await pg.screenshot({path:out+'home-390.png'});
console.log('390 docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await b.close(); srv.close();
