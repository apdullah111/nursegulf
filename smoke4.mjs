import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4213);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots6',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[];
const mk=async(w,h,sf,mob)=>{const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:sf,isMobile:!!mob,hasTouch:!!mob});pg.on('pageerror',e=>errs.push('ERR '+e.message));return pg};
const click=async(pg,t)=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0);if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no '+t);await wait(500)};

let pg=await mk(1280,900,1);
await pg.goto('http://localhost:4213/'); await pg.evaluate(()=>localStorage.clear());

for (const [name,id] of [['bowtie','nclex-0057'],['matrix','nclex-0058'],['cloze','nclex-0059']]) {
  await pg.goto(`http://localhost:4213/?item=${id}#/practice/all`,{waitUntil:'networkidle0'}); await wait(700);
  await pg.screenshot({path:`/downloads/shots6/d-practice-${name}.png`});
  await pg.goto(`http://localhost:4213/?item=${id}#/mock`,{waitUntil:'networkidle0'}); await wait(600);
  await click(pg,'NCLEX-RN'); await wait(400);
  await click(pg,'Start'); await wait(800);
  await pg.screenshot({path:`/downloads/shots6/d-exam-${name}.png`});
}

// bowtie: answer, submit, review
await pg.evaluate(()=>{document.querySelectorAll('.ex-shell .iv-select').forEach((s,i)=>{s.value=String(i);s.dispatchEvent(new Event('change',{bubbles:true}))})});
await wait(300);
await click(pg,'Review'); await wait(400);
await pg.screenshot({path:'/downloads/shots6/d-exam-bowtie-review-grid.png'});
await click(pg,'Return to question'); await wait(300);
await click(pg,'Submit exam'); await wait(300);
await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click()); await wait(900);
await pg.screenshot({path:'/downloads/shots6/d-results.png'});
await pg.evaluate(()=>{const d=document.querySelector('details.review');if(d){d.open=true;d.scrollIntoView();}}); await wait(400);
await pg.screenshot({path:'/downloads/shots6/d-review-bowtie.png'});

// cases: screen 1 of case 1 (highlight) and case 2 (DKA)
for (const [name,idx] of [['case1',0],['case2',1]]) {
  await pg.goto('http://localhost:4213/#/cases',{waitUntil:'networkidle0'}); await wait(800);
  const ok=await pg.evaluate(i=>{const t=[...document.querySelectorAll('.topic')][i];if(!t)return false;t.click();return true},idx);
  await wait(800);
  await pg.screenshot({path:`/downloads/shots6/d-${name}.png`});
  if(name==='case2'){ console.log('case2 opened', ok, await pg.evaluate(()=>document.querySelectorAll('.step').length)); }
}
// exam view of case 1 screen 1
await pg.goto('http://localhost:4213/#/mock',{waitUntil:'networkidle0'}); await wait(700);
await click(pg,'NCLEX-RN'); await wait(400);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Case study'));c?.querySelector('button')?.click();});
await wait(1200);
await pg.screenshot({path:'/downloads/shots6/d-case-exam.png'});

// 390 pass
pg=await mk(390,844,2,true);
await pg.goto('http://localhost:4213/?item=nclex-0057#/practice/all',{waitUntil:'networkidle0'}); await wait(700);
await pg.screenshot({path:'/downloads/shots6/m-practice-bowtie.png'});
await pg.goto('http://localhost:4213/?item=nclex-0058#/practice/all',{waitUntil:'networkidle0'}); await wait(700);
await pg.screenshot({path:'/downloads/shots6/m-practice-matrix.png'});
console.log('ERRORS:', errs.length?errs.slice(0,6):'none');
await b.close(); srv.close();
