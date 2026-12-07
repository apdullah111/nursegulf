import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4212);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots5',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=async(pg,t)=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0);if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no '+t);await wait(500)};
const errs=[];
const mk=async(w,h,sf,mob)=>{const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:sf,isMobile:!!mob,hasTouch:!!mob});pg.on('pageerror',e=>errs.push('ERR '+e.message));return pg};

// ---------- 1280
let pg=await mk(1280,900,1);
await pg.goto('http://localhost:4212/',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.reload({waitUntil:'networkidle0'}); await wait(800);
await click(pg,'Practice'); await wait(700);
await pg.evaluate(()=>document.querySelectorAll('.iv-opt')[1]?.click()); await wait(200);
await click(pg,'Check answer'); await wait(500);
await pg.screenshot({path:'/downloads/shots5/d-practice-answer.png'});

// ---------- case + review
await pg.goto('http://localhost:4212/?fixtures=1#/mock',{waitUntil:'networkidle0'}); await wait(600);
await click(pg,'NCLEX-RN'); await wait(500);
await pg.goto('http://localhost:4212/?fixtures=1#/mock',{waitUntil:'networkidle0'}); await wait(800);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Case study'));c?.querySelector('button')?.click();});
await wait(1200);
await pg.screenshot({path:'/downloads/shots5/d-case.png'});
await pg.evaluate(()=>document.querySelectorAll('.iv-opt')[2]?.click()); await wait(200);
// go to last screen and submit
for(let k=0;k<6;k++){ try{ await click(pg,'Next'); }catch(e){} }
await wait(400);
try{ await click(pg,'Submit exam'); await wait(400); await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click()); await wait(900);}catch(e){console.log('submit step',e.message)}
await pg.screenshot({path:'/downloads/shots5/d-results.png'});
await pg.evaluate(()=>{const d=document.querySelector('details.review');if(d){d.open=true;d.scrollIntoView();}}); await wait(400);
await pg.screenshot({path:'/downloads/shots5/d-review.png'});

// ---------- 390
pg=await mk(390,844,2,true);
await pg.goto('http://localhost:4212/',{waitUntil:'networkidle0'}); await wait(800);
await click(pg,'Practice'); await wait(600);
await pg.evaluate(()=>document.querySelectorAll('.iv-opt')[0]?.click()); await wait(200);
await click(pg,'Check answer'); await wait(400);
await pg.screenshot({path:'/downloads/shots5/m-practice-answer.png'});
console.log('ERRORS:', errs.length?errs.slice(0,6):'none');
await b.close(); srv.close();
