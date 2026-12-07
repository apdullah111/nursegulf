import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{let p=path.join('dist',q.url==='/'?'index.html':q.url.split('?')[0]);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4203);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots4',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=async(pg,t)=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0&&!b.closest('.exam-overlay'));if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no button: '+t);await wait(450)};

for(const [k,v] of Object.entries({m:{width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true},d:{width:1280,height:900,deviceScaleFactor:1}})){
  const pg=await b.newPage(); await pg.setViewport(v);
  const errs=[]; pg.on('pageerror',e=>errs.push(String(e)));
  await pg.goto('http://localhost:4203/',{waitUntil:'networkidle0'}); await wait(800);
  const snap=async n=>{await pg.screenshot({path:`/downloads/shots4/${k}-${n}.png`})};
  await snap('home');

  await click(pg,'Topics'); await wait(300); await snap('topics');

  await click(pg,'Practice');
  await pg.evaluate(()=>document.querySelectorAll('.opt')[1].click()); await wait(200);
  await click(pg,'Check answer'); await wait(400); await snap('practice');

  await click(pg,'Mock'); await snap('mock-intro');
  await click(pg,'Full mock'); await wait(700);
  await pg.evaluate(()=>document.querySelectorAll('.exam-choice input')[0].click()); await wait(250);
  await snap('exam');

  await click(pg,'Review'); await wait(500); await snap('exam-review');

  // submit confirmation from inside the review panel
  await pg.evaluate(()=>{const p=document.querySelector('.exam-panel');const btn=[...p.querySelectorAll('button')].find(b=>b.textContent.trim()==='Submit exam');btn.click();});
  await wait(500); await snap('exam-submit');

  // confirm inside the dialog only
  await pg.evaluate(()=>document.querySelector('.exam-dialog button.primary').click());
  await wait(700); await snap('exam-results');

  // progress after the mock
  await click(pg,'View progress'); await wait(500); await snap('progress');

  console.log(k,'errors:',errs.length?errs:'none');
  await pg.close();
}
await b.close(); srv.close(); console.log('ok');
