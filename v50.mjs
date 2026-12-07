import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4310);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots24/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4310/',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}})));
await pg.goto('http://localhost:4310/?item=nclex-0504#/practice/all',{waitUntil:'networkidle0'}); await wait(1200);
console.log('STATE',JSON.stringify(await pg.evaluate(()=>({instr:document.querySelector('.iv-instr')?.innerText,type:document.querySelector('.qhead .note')?.innerText,
  boxes:document.querySelectorAll('.iv-opt input[type=checkbox]').length,radios:document.querySelectorAll('.iv-opt input[type=radio]').length,
  rule:document.querySelector('.sata-rule')?.innerText.replace(/\n/g,' | ')}))));
await pg.evaluate(()=>{const os=[...document.querySelectorAll('.iv-opt')]; [0,1,2,4].forEach(i=>os[i].click());}); await wait(300);
await pg.screenshot({path:out+'sata-answer-1280.png'});
await pg.evaluate(()=>[...document.querySelectorAll('.actions .btn.p')].pop().click()); await wait(600);
console.log('RESULT',JSON.stringify(await pg.evaluate(()=>({
  sum:document.querySelector('.sata-sum')?.innerText.replace(/\n/g,' | '),
  marks:[...document.querySelectorAll('.iv-mark')].map(m=>m.className.replace('iv-mark ','')+':'+m.innerText),
  opts:[...document.querySelectorAll('.iv-opt')].map(o=>o.className.replace('iv-opt','').trim()),
  cls:document.querySelector('.sata-sum')?.className,
}))));
await pg.screenshot({path:out+'sata-credit-1280.png'});
await pg.screenshot({path:out+'sata-credit-full-1280.png',fullPage:true});
await pg.evaluate(()=>[...document.querySelectorAll('.sata-rule button')].find(b=>/All or nothing/.test(b.innerText)).click()); await wait(500);
console.log('ALLORNONE',JSON.stringify(await pg.evaluate(()=>({sum:document.querySelector('.sata-sum')?.innerText.replace(/\n/g,' | '),stored:localStorage.getItem('ng.sata.rule.v1')}))));
await pg.screenshot({path:out+'sata-allornothing-1280.png'});
await pg.evaluate(()=>localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}})));
await pg.goto('http://localhost:4310/#/mock',{waitUntil:'networkidle0'}); await wait(1200);
console.log('GULF MOCK',JSON.stringify(await pg.evaluate(()=>({
  cards:[...document.querySelectorAll('.grid-t .topic')].map(t=>t.innerText.replace(/\n/g,' | ').slice(0,80)),
  read:document.querySelector('.sec .sub')?.innerText.slice(0,150),
}))));
await pg.screenshot({path:out+'mock-gulf-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.evaluate(()=>localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}})));
await pg.evaluate(()=>localStorage.setItem('ng.sata.rule.v1','partial'));
await pg.goto('http://localhost:4310/?item=nclex-0504&r=1#/practice/all',{waitUntil:'networkidle0'}); await wait(1000);
await pg.evaluate(()=>{const os=[...document.querySelectorAll('.iv-opt')]; [0,1,2,4].forEach(i=>os[i].click());}); await wait(200);
await pg.evaluate(()=>[...document.querySelectorAll('.actions .btn.p')].pop().click()); await wait(600);
await pg.screenshot({path:out+'sata-credit-390.png',fullPage:true});
console.log('390 docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await b.close(); srv.close();
