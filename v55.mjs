import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4350);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots28/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:1280,height:1000});
for (const [name,hash] of [['home','#/'],['study','#/learn'],['practice','#/practice/all'],['mock','#/mock'],['mistakes','#/mistakes'],['progress','#/progress'],['jobs','#/jobs'],['scholarships','#/scholarships']]){
  await pg.goto('http://localhost:4350/'+hash,{waitUntil:'networkidle0'}); await wait(900);
  const texts=await pg.evaluate(()=>[...document.querySelectorAll('main .note, main .fund-note')].map(n=>n.innerText.replace(/\n/g,' ').slice(0,70)));
  console.log('   notes:',JSON.stringify(texts));
  if(name==='scholarships') await pg.screenshot({path:out+'scholarships-1280.png'});
}
await b.close(); srv.close();
