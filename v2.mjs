import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4216);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots8',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[];
const mk=async(w,h,sf,mob)=>{const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:sf,isMobile:!!mob,hasTouch:!!mob});pg.on('pageerror',e=>errs.push('ERR '+e.message));pg.on('console',m=>{if(m.type()==='error'&&!/favicon/.test(m.text()))errs.push('CONSOLE '+m.text().slice(0,120))});return pg};
const click=async(pg,t)=>{const ok=await pg.evaluate(x=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(x)&&b.getBoundingClientRect().width>0&&!b.closest('.ex-dialog'));if(!e)return false;e.click();return true},t);if(!ok)throw new Error('no '+t);await wait(420)};
const shot=(pg,n)=>pg.screenshot({path:`/downloads/shots8/${n}.png`});
const IDS='gulf-0001,nclex-0007,nclex-0008,nclex-0009,nclex-0001';

let pg=await mk(1280,900,1);
await pg.goto('http://localhost:4216/'); await pg.evaluate(()=>localStorage.clear());

// exam shell per type
for (const [name,id] of [['matrix','nclex-0008'],['cloze','nclex-0009']]) {
  await pg.evaluate(()=>localStorage.clear());
  await pg.goto(`http://localhost:4216/?item=${id}#/mock`,{waitUntil:'networkidle0'}); await wait(600);
  await click(pg,'NCLEX-RN'); await wait(350); await click(pg,'Start'); await wait(700);
  await shot(pg,`d-${name}-exam`);
  if(name==='matrix'){ const h=await pg.evaluate(()=>[...document.querySelectorAll('.ex-shell .iv-matrix thead th')].map(t=>t.textContent)); console.log('MATRIX COLS',h); }
}

// mixed exam for review
await pg.evaluate(()=>localStorage.clear());
await pg.goto(`http://localhost:4216/?item=${IDS}#/mock`,{waitUntil:'networkidle0'}); await wait(600);
await click(pg,'NCLEX-RN'); await wait(350); await click(pg,'Start'); await wait(800);
const n=await pg.evaluate(()=>document.querySelectorAll('.ex-cell').length);
await shot(pg,'d-mixed-exam');
// answer each screen crudely then submit
for(let k=0;k<5;k++){
  await pg.evaluate(()=>{const s=document.querySelectorAll('.ex-shell .iv-select');if(s.length){s.forEach((x,i)=>{x.value=String(i);x.dispatchEvent(new Event('change',{bubbles:true}))})}else{document.querySelector('.ex-shell .iv-opt')?.click()}});
  await wait(200);
  if(k<4) await click(pg,'Next');
}
await click(pg,'Submit exam'); await wait(300);
await pg.evaluate(()=>document.querySelector('.ex-dialog button.primary')?.click()); await wait(900);
await shot(pg,'d-results');
const typesFound=await pg.evaluate(()=>[...document.querySelectorAll('details.review')].map(d=>d.querySelector('summary .t')?.textContent?.slice(0,40)));
console.log('REVIEW ITEMS',typesFound);
// expand each and shoot
for(let k=0;k<5;k++){
  await pg.evaluate(i=>{const ds=[...document.querySelectorAll('details.review')];ds.forEach((d,j)=>{d.open=(j===i)});ds[i]?.scrollIntoView({block:'start'})},k);
  await wait(350);
  await shot(pg,`d-review-${k+1}`);
}
// case duplication + DKA grouping
await pg.goto('http://localhost:4216/#/cases',{waitUntil:'networkidle0'}); await wait(700);
const caseTitles=await pg.evaluate(()=>[...document.querySelectorAll('.topic h3')].map(h=>h.textContent));
console.log('CASES',caseTitles);
await pg.evaluate(()=>{[...document.querySelectorAll('.topic')][1]?.click()}); await wait(700);
const steps=await pg.evaluate(()=>[...document.querySelectorAll('.step summary b')].map(b=>b.textContent));
console.log('CASE2 STEPS',steps);
await shot(pg,'d-case2-browse');
await pg.evaluate(()=>{const d=document.querySelector('details.step');if(d){d.open=true;d.scrollIntoView()}}); await wait(400);
await shot(pg,'d-case2-step1');
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4216/#/mock',{waitUntil:'networkidle0'}); await wait(600);
await click(pg,'NCLEX-RN'); await wait(350);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Case study'));c?.querySelector('button')?.click()});
await wait(1100); await shot(pg,'d-case1-exam');

// 390 pass
pg=await mk(390,844,2,true);
await pg.goto('http://localhost:4216/',{waitUntil:'networkidle0'}); await wait(800); await shot(pg,'m-home');
await pg.goto('http://localhost:4216/?item=nclex-0008#/practice/all',{waitUntil:'networkidle0'}); await wait(700); await shot(pg,'m-practice-matrix');
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4216/?item=nclex-0007#/mock',{waitUntil:'networkidle0'}); await wait(600);
await click(pg,'NCLEX-RN'); await wait(350); await click(pg,'Start'); await wait(700);
await shot(pg,'m-exam-bowtie');
console.log('ERRORS:',errs.length?errs.slice(0,5):'none');
await b.close(); srv.close();
