import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4236);
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
let gulf=[];
for (const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));const it=d.items||d;for(const i of it) if(i.track==='gulf'&&i.item_type==='mcq') gulf.push(i.id);}
gulf=gulf.slice(0,200);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
await pg.goto('http://localhost:4236/#/home',{waitUntil:'networkidle0'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const s={key:'m'+Date.now(),track:'gulf',title:'Full simulation',itemIds:gulf,index:3,answers:{[gulf[3]]:1},flags:{},startedAt:Date.now(),deadline:Date.now()+120*60000,breakUsed:false,phase:'exam',part:0};
await Promise.all([
  pg.waitForNavigation({waitUntil:'networkidle0'}),
  pg.evaluate((x)=>{localStorage.clear();localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf'}));localStorage.setItem('ng.exam.v2',JSON.stringify(x));window.__len=(localStorage.getItem('ng.exam.v2')||'').length;return window.__len;},s),
]);
await wait(1000);
console.log('keys after load:', await pg.evaluate(()=>Object.keys(localStorage).join(',')+' | sn='+!!document.querySelector('.sn')));
console.log('stored:', await pg.evaluate(()=>{const x=JSON.parse(localStorage.getItem('ng.exam.v2')||'{}');return x.part+'/'+x.index;}));
console.log('header:', await pg.evaluate(()=>document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' / ')||'no shell'));
await pg.screenshot({path:'/downloads/shots15/l-mobile-question.png'});
await b.close(); srv.close();
