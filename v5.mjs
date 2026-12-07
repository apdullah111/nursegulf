import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4219);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots9',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[];
const mk=async(w,h,sf,mob)=>{const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:sf,isMobile:!!mob,hasTouch:!!mob});pg.on('pageerror',e=>errs.push('ERR '+e.message));pg.on('console',m=>{if(m.type()==='error'&&!/favicon/.test(m.text()))errs.push('CONSOLE '+m.text().slice(0,120))});return pg};

// ---- 1. 390 matrix in practice
let pg=await mk(390,844,2,true);
await pg.goto('http://localhost:4219/'); await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4219/?item=nclex-0008#/practice/all',{waitUntil:'networkidle0'}); await wait(800);
await pg.evaluate(()=>document.querySelectorAll('.iv-cell input')[0]?.click()); await wait(250);
await pg.screenshot({path:'/downloads/shots9/m-matrix-fixed.png'});
const clip=await pg.evaluate(()=>{const t=document.querySelector('.iv-matrix');const r=t.getBoundingClientRect();return {w:Math.round(r.width),doc:document.documentElement.clientWidth,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth}});
console.log('MATRIX 390',clip);
await pg.close();

// ---- 2. full gulf simulation
pg=await mk(1280,900,1);
await pg.goto('http://localhost:4219/'); await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4219/#/mock',{waitUntil:'networkidle0'}); await wait(800);
const btn=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));const b=c?.querySelector('button');return b?{t:b.textContent.trim(),d:b.disabled}:null});
console.log('FULL BTN',btn);
await pg.screenshot({path:'/downloads/shots9/d-mock-full.png'});
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click()});
await wait(1000);
const start=await pg.evaluate(()=>({badge:document.querySelector('.ex-badge')?.textContent,page:document.querySelector('.ex-page')?.textContent,clock:document.querySelector('.ex-clock')?.textContent}));
console.log('START',start);
await pg.screenshot({path:'/downloads/shots9/d-full-item1.png'});

// answer + next 99 times
const nextOnce=async()=>{await pg.evaluate(()=>{document.querySelector('.ex-shell .iv-opt')?.click();const btn=[...document.querySelectorAll('.ex-nav button')].find(b=>b.textContent.trim()==='Next');btn?.click()});await wait(35)};
for(let k=0;k<99;k++){ await nextOnce(); }
const at100=await pg.evaluate(()=>({page:document.querySelector('.ex-page')?.textContent,badge:document.querySelector('.ex-badge')?.textContent,clock:document.querySelector('.ex-clock')?.textContent}));
console.log('AT 100',at100);
await pg.screenshot({path:'/downloads/shots9/d-part1-end.png'});
// cross the boundary
await pg.evaluate(()=>{document.querySelector('.ex-shell .iv-opt')?.click();const btn=[...document.querySelectorAll('.ex-nav button')].find(b=>b.textContent.trim()==='Next');btn?.click()});
await wait(600);
const brk=await pg.evaluate(()=>({h2:document.querySelector('.ex-break h2')?.textContent,clock:document.querySelector('.ex-clock')?.textContent,txt:document.querySelector('.ex-break p')?.textContent}));
console.log('BREAK',brk);
await pg.screenshot({path:'/downloads/shots9/d-break.png'});
// resume
await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('End break'));b?.click()});
await wait(600);
const p2=await pg.evaluate(()=>({page:document.querySelector('.ex-page')?.textContent,badge:document.querySelector('.ex-badge')?.textContent,clock:document.querySelector('.ex-clock')?.textContent}));
console.log('PART2',p2);
await pg.screenshot({path:'/downloads/shots9/d-part2-start.png'});
// jump to the last item through review, then submit
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-nav button')].find(x=>x.textContent.trim()==='Review');b?.click()});
await wait(500);
await pg.evaluate(()=>{const cells=[...document.querySelectorAll('.ex-cell')];cells[cells.length-1]?.click()});
await wait(500);
const last=await pg.evaluate(()=>({page:document.querySelector('.ex-page')?.textContent,submit:[...document.querySelectorAll('.ex-nav button')].some(b=>b.textContent.trim()==='Submit exam')}));
console.log('LAST',last);
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-nav button')].find(x=>x.textContent.trim()==='Submit exam');b?.click()});
await wait(500); await pg.screenshot({path:'/downloads/shots9/d-submit-dialog.png'});
await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click());
await wait(1200);
const res=await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent,pct:document.querySelector('.score-hero b')?.textContent,sub:document.querySelector('.sub')?.textContent}));
console.log('RESULT',res);
await pg.screenshot({path:'/downloads/shots9/d-result.png'});
console.log('ERRORS:',errs.length?errs.slice(0,5):'none');
await b.close(); srv.close();
