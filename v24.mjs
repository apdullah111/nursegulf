import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4242);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4242/#/home',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
const st={key:'bt-'+Date.now(),track:'nclex',title:'Bowtie check',itemIds:['nclex-0007'],index:0,answers:{},flags:{},startedAt:Date.now(),deadline:Date.now()+60*60000,breakUsed:false,phase:'exam',part:0};
await pg.evaluate((s)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex'}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},st);
await pg.goto('http://localhost:4242/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(b=>/Begin|Start|Next/i.test(b.textContent)); btn?.click();}); await wait(700);
const m=await pg.evaluate(()=>{
  const d=document.querySelector('.bt-diagram');
  return {hasDiagram:!!d, lines:document.querySelectorAll('.bt-lines line').length,
    slots:document.querySelectorAll('.bt-slot').length, chips:document.querySelectorAll('.bt-chip').length,
    cols:[...document.querySelectorAll('.bt-col')].map(c=>c.className)};
});
console.log('bowtie:', JSON.stringify(m));
await pg.evaluate(()=>document.querySelector('.bt-diagram')?.scrollIntoView({block:'center'})); await wait(300);
await pg.screenshot({path:out+'bowtie-lines-desktop.png'});
await pg.evaluate(()=>document.querySelector('.bt-bank')?.scrollIntoView({block:'center'})); await wait(300);
await pg.screenshot({path:out+'bowtie-bank.png'});
// place a chip and re-measure
await pg.evaluate(()=>document.querySelector('.bt-chip')?.click()); await wait(400);
console.log('after place:', JSON.stringify(await pg.evaluate(()=>({lines:document.querySelectorAll('.bt-lines line').length, filled:document.querySelectorAll('.bt-slot.filled').length}))));
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(1600);
await pg.goto('http://localhost:4242/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(b=>/Begin|Start|Next/i.test(b.textContent)); btn?.click();}); await wait(700);
await pg.evaluate(()=>document.querySelector('.bt-diagram')?.scrollIntoView({block:'center'})); await wait(400);
await pg.screenshot({path:out+'bowtie-lines-390.png'});
await b.close(); srv.close();
