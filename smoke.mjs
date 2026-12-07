import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let p=path.join('dist',q.url==='/'?'index.html':q.url.split('?')[0]);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4210);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/smoke',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
const errs=[]; pg.on('pageerror',e=>errs.push('PAGEERROR '+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('CONSOLE '+m.text().slice(0,200))});
const snap=n=>pg.screenshot({path:`/downloads/smoke/${n}.png`});
const click=async t=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0);if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no '+t);await wait(500)};
await pg.goto('http://localhost:4210/',{waitUntil:'networkidle0'}); await wait(900);
await snap('01-home-gulf');
await click('Practice'); await wait(600); await snap('02-practice');
const okPick=await pg.evaluate(()=>{const o=document.querySelector('.iv-opt');if(!o)return false;o.click();return true});
await wait(200); await click('Check answer'); await wait(400); await snap('03-practice-answer');
console.log('practice pick',okPick);
await click('Mock'); await wait(400); await snap('04-mock');
await click('Start'); await wait(900); await snap('05-exam');
console.log('exam shell?', await pg.evaluate(()=>!!document.querySelector('.ex-shell')));
// answer + review
await pg.evaluate(()=>document.querySelector('.iv-opt')?.click()); await wait(200);
await click('Review'); await wait(600); await snap('06-exam-review');
await click('Return to question'); await wait(300);
// nclex track
await pg.goto('http://localhost:4210/#/home',{waitUntil:'networkidle0'}); await wait(600);
await click('NCLEX-RN'); await wait(600); await snap('07-home-nclex');
await click('Study'); await wait(600); await snap('08-study-nclex');
// fixtures: case studies
await pg.goto('http://localhost:4210/?fixtures=1#/cases',{waitUntil:'networkidle0'}); await wait(900);
await snap('09-cases');
const caseOpen=await pg.evaluate(()=>{const t=document.querySelector('.topic');if(!t)return false;t.click();return true});
await wait(700); await snap('10-case-detail');
console.log('case open',caseOpen);
console.log('ERRORS:', errs.length?errs.slice(0,8):'none');
await b.close(); srv.close();
