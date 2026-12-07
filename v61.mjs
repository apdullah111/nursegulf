import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(u==='/courses/index.json'||u==='/events/index.json'){
    const f=u.startsWith('/courses')?'/tmp/fixture-courses.json':'/tmp/fixture-events.json';
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(f));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4365);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const navFit=()=>pg.evaluate(()=>{
  const nav=document.querySelector('.nav-d');
  const btns=[...nav.querySelectorAll('button')];
  return {rows:new Set(btns.map(x=>Math.round(x.getBoundingClientRect().top))).size,
    navRight:Math.round(nav.getBoundingClientRect().right),
    trackLeft:Math.round(document.querySelector('.track-switch').getBoundingClientRect().left),
    wrapped:btns.filter(x=>x.getBoundingClientRect().height>40).map(x=>x.innerText),
    docW:document.documentElement.scrollWidth};
});
for(const w of [1440,1280,1180,1024,900]){
  await pg.setViewport({width:w,height:900});
  await pg.goto('http://localhost:4365/#/events',{waitUntil:'networkidle0'}); await wait(1000);
  console.log(w,JSON.stringify(await navFit()));
}
await b.close(); srv.close();
