import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4303);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const pg=await b.newPage();
pg.on('console',m=>console.log('CONSOLE',m.text()));
pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4303/#/',{waitUntil:'networkidle0'}); await new Promise(r=>setTimeout(r,800));
console.log(await pg.evaluate(()=>({
  htmlStyle:document.documentElement.getAttribute('style'),
  varVal:getComputedStyle(document.documentElement).getPropertyValue('--nav-h'),
  tbH:document.querySelector('.tabbar')?.getBoundingClientRect().height,
  pad:getComputedStyle(document.querySelector('.app')).paddingBottom,
  hasRef:!!document.querySelector('.tabbar'),
})));
await b.close(); srv.close();
