import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4215);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots7',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[];
const mk=async(w,h,sf,mob)=>{const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:sf,isMobile:!!mob,hasTouch:!!mob});pg.on('pageerror',e=>errs.push('ERR '+e.message));pg.on('console',m=>{if(m.type()==='error'&&!/favicon/.test(m.text()))errs.push('CONSOLE '+m.text().slice(0,120))});return pg};
const click=async(pg,t)=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0);if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no '+t);await wait(450)};
const shot=(pg,n)=>pg.screenshot({path:`/downloads/shots7/${n}.png`});

let pg=await mk(1280,900,1);
await pg.goto('http://localhost:4215/'); await pg.evaluate(()=>localStorage.clear());

// 1. bowtie practice + reveal
await pg.goto('http://localhost:4215/?item=nclex-0007#/practice/all',{waitUntil:'networkidle0'}); await wait(700);
await shot(pg,'d-bowtie-practice');
const cols=await pg.evaluate(()=>[...document.querySelectorAll('.iv-bowtie-col h4')].map(h=>h.textContent));
await pg.evaluate(()=>{document.querySelectorAll('.iv-bowtie-col select').forEach((s,i)=>{s.value=String(i);s.dispatchEvent(new Event('change',{bubbles:true}))})});
await wait(300); await click(pg,'Check answer'); await wait(500);
await shot(pg,'d-bowtie-answer');
const labels=await pg.evaluate(()=>[...document.querySelectorAll('.expl-block h4')].map(h=>h.textContent));
console.log('BOWTIE COLS',cols,'| EXPL LABELS',labels);

// 2. bowtie in the exam shell
await pg.goto('http://localhost:4215/?item=nclex-0007#/mock',{waitUntil:'networkidle0'}); await wait(600);
await click(pg,'NCLEX-RN'); await wait(400); await click(pg,'Start'); await wait(800);
await shot(pg,'d-bowtie-exam');
await pg.evaluate(()=>{document.querySelectorAll('.ex-shell .iv-select').forEach((s,i)=>{s.value=String(i);s.dispatchEvent(new Event('change',{bubbles:true}))})});
await wait(300); await click(pg,'Submit exam'); await wait(300);
await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click()); await wait(900);
await pg.evaluate(()=>{const d=document.querySelector('details.review');if(d){d.open=true;d.scrollIntoView();}}); await wait(400);
await shot(pg,'d-bowtie-review');

// 3. gulf full simulation
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4215/#/mock',{waitUntil:'networkidle0'}); await wait(700);
await shot(pg,'d-mock-gulf');
const fullBtn=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));const btn=c?.querySelector('button');return btn?{text:btn.textContent.trim(),disabled:btn.disabled}:null});
console.log('FULL SIM BTN',fullBtn);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click();});
await wait(1200);
const info=await pg.evaluate(()=>({badge:document.querySelector('.ex-badge')?.textContent,clock:document.querySelector('.ex-clock')?.textContent,page:document.querySelector('.ex-page')?.textContent}));
console.log('EXAM',info);
await shot(pg,'d-gulf-full-exam');
// jump to item 100 through the review grid, then Next -> break
await click(pg,'Review'); await wait(400);
await pg.evaluate(()=>{const cells=[...document.querySelectorAll('.ex-cell')];cells[99]?.click();});
await wait(400);
await click(pg,'Next'); await wait(600);
const brk=await pg.evaluate(()=>document.querySelector('.ex-break h2')?.textContent||'no-break');
console.log('BREAK SCREEN:',brk);
await shot(pg,'d-gulf-break');
console.log('ERRORS:',errs.length?errs.slice(0,5):'none');
await b.close(); srv.close();
