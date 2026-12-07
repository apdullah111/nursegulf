import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4382);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4382/',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,3000));
console.log(JSON.stringify(await pg.evaluate(()=>({
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
  stored: (()=>{try{return localStorage.getItem('nursegulf.motion')}catch{return 'blocked'}})(),
  motionBtn: (document.querySelector('.motion-btn')||{}).outerHTML?.slice(0,120),
  pressed: document.querySelector('.motion-btn')?.getAttribute('aria-pressed'),
}))));
await b.close(); srv.close();
