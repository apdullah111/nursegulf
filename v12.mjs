import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4227);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
const shot=n=>pg.screenshot({path:`/downloads/shots13/${n}.png`});
fs.mkdirSync('/downloads/shots13',{recursive:true});

// home count
await pg.goto('http://localhost:4227/#/home',{waitUntil:'networkidle0'}); await wait(1200);
const homeNote=await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent);
console.log('HOME NOTE:', homeNote);

// 200-item SNLE full simulation
await pg.goto('http://localhost:4227/#/mock',{waitUntil:'networkidle0'}); await wait(800);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));c?.querySelector('button')?.click()});
await wait(1200);
const head=await pg.evaluate(()=>({head:document.querySelector('.ex-top-right')?.textContent,opts:document.querySelectorAll('.ex-shell .iv-opt').length,cls:document.querySelector('.ex-shell')?.className}));
console.log('SNLE EXAM:', JSON.stringify(head));
await shot('d-snle-200');
// walk 6 items and confirm every one is a plain four-option MCQ
const seen=[];
for(let i=0;i<6;i++){
  seen.push(await pg.evaluate(()=>({h:document.querySelector('.ex-top-right')?.textContent,o:document.querySelectorAll('.ex-shell .iv-opt').length,bt:!!document.querySelector('.bt-diagram'),mx:!!document.querySelector('.iv-matrix')})));
  await pg.evaluate(()=>{document.querySelectorAll('.ex-shell .iv-opt')[0]?.click(); const b=[...document.querySelectorAll('.ex-nav button')].find(x=>x.textContent.trim()==='Next'); b?.click()});
  await wait(200);
}
console.log('WALK:', JSON.stringify(seen));
await shot('d-snle-200-b');

// pin attack: a bowtie id pinned while the gulf track is active
await pg.goto('http://localhost:4227/?item=nclex-0007#/mock',{waitUntil:'networkidle0'}); await wait(800);
const disabled=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent.includes('Full simulation'));const btn=c?.querySelector('button');return {disabled:btn?.disabled,label:btn?.textContent}});
console.log('PIN ATTACK:', JSON.stringify(disabled));
await shot('d-snle-pin-guard');

// mobile home + results
await pg.goto('http://localhost:4227/#/home',{waitUntil:'networkidle0'}); await wait(1000);
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(800);
await pg.evaluate(()=>window.scrollTo(0,520)); await wait(500); await shot('m-home-scrolled');
await b.close(); srv.close(); console.log('done');
