import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4248);
const files=JSON.parse(fs.readFileSync('public/bank/index.json'))['files'];
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const gulf=all.filter(i=>i.track==='gulf'&&i.item_type==='mcq').slice(0,12);
const now=Date.now(), day=86400000;
const mistakes={};
mistakes[gulf[0].id]={track:'gulf',wrong:3,days:[],lastCorrectAt:0,lastWrongAt:now-day,firstAt:now-5*day};
mistakes[gulf[1].id]={track:'gulf',wrong:1,days:[new Date(now-day).toISOString().slice(0,10)],lastCorrectAt:now-day,lastWrongAt:now-4*day,firstAt:now-4*day};
mistakes[gulf[2].id]={track:'gulf',wrong:2,days:[],lastCorrectAt:0,lastWrongAt:now-2*day,firstAt:now-6*day};
mistakes[gulf[3].id]={track:'gulf',wrong:1,days:[],lastCorrectAt:0,lastWrongAt:now-3600e3,firstAt:now-3600e3};
const store={track:'gulf',answers:{},mocks:[],mistakes};
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--hide-scrollbars']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4248/#/home',{waitUntil:'networkidle0'});
await pg.evaluate((s)=>{localStorage.clear();localStorage.setItem('ng.store.v2',JSON.stringify(s));},store);
await pg.goto('http://localhost:4248/?r='+Date.now()+'#/mistakes',{waitUntil:'networkidle0'}); await wait(1000);
console.log('screen:', JSON.stringify(await pg.evaluate(()=>({
  count:document.querySelector('.mist-count')?.innerText,
  rows:document.querySelectorAll('.mist-row').length,
  reasons:[...document.querySelectorAll('.mist-reason')].map(r=>r.innerText),
  nav:[...document.querySelectorAll('.nav-d button')].map(b=>b.innerText).join('|'),
}))));
await pg.screenshot({path:out+'mistakes-1280.png'});
// start the drill
await pg.evaluate(()=>[...document.querySelectorAll('button')].find(b=>/Start the drill/.test(b.textContent))?.click()); await wait(1200);
console.log('drill:', JSON.stringify(await pg.evaluate(()=>({hash:location.hash, header:document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' / '), rail:document.querySelectorAll('.sn-q').length}))));
await pg.screenshot({path:out+'mistakes-drill-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(1600);
await pg.evaluate(()=>localStorage.removeItem('ng.exam.v2'));
await pg.goto('http://localhost:4248/?r='+Date.now()+'#/mistakes',{waitUntil:'networkidle0'}); await wait(900);
await pg.screenshot({path:out+'mistakes-390.png'});
await pg.evaluate(()=>[...document.querySelectorAll('button')].find(b=>/Start the drill/.test(b.textContent))?.click()); await wait(900);
await pg.screenshot({path:out+'mistakes-drill-390.png'});
console.log('390:', JSON.stringify(await pg.evaluate(()=>({count:document.querySelector('.mist-count')?.innerText, rows:document.querySelectorAll('.mist-row').length, docW:document.documentElement.scrollWidth, store:Object.keys(JSON.parse(localStorage.getItem('ng.store.v2')||'{}')), mistakes:Object.keys(JSON.parse(localStorage.getItem('ng.store.v2')||'{}').mistakes||{}).length, hash:location.hash}))));
await b.close(); srv.close();
