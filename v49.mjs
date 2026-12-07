import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4306);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:320,height:568,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4306/#/',{waitUntil:'networkidle0'}); await wait(600);
console.log(JSON.stringify(await pg.evaluate(()=>{
  const tb=document.querySelector('.tabbar');
  const wide=[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>320.5).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,28),right:Math.round(e.getBoundingClientRect().right),w:Math.round(e.getBoundingClientRect().width)})).slice(0,8);
  return {barW:Math.round(tb.getBoundingClientRect().width), cols:getComputedStyle(tb).gridTemplateColumns, docW:document.documentElement.scrollWidth, wide};
})));
await b.close(); srv.close();
