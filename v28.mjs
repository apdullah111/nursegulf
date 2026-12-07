import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4251);
const files=JSON.parse(fs.readFileSync('public/bank/index.json'))['files'];
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const gulf=all.filter(i=>i.track==='gulf'&&i.item_type==='mcq').slice(0,6);
const ids=gulf.map(i=>i.id).join(',');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--hide-scrollbars']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4251/#/home',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4251/?item='+ids+'#/mock',{waitUntil:'networkidle0'}); await wait(900);
const cards=await pg.evaluate(()=>[...document.querySelectorAll('.topic')].map(c=>({t:c.querySelector('h3')?.innerText, btn:!c.querySelector('button')?.disabled})));
console.log('cards:', JSON.stringify(cards));
// click Start on the Full simulation card
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Full simulation/.test(x.innerText)); c?.querySelector('button')?.click();}); await wait(900);
console.log('exam title:', await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').title), '| items:', await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').itemIds?.length));
// and the honest case: a real full simulation keeps its name
await pg.evaluate(()=>localStorage.clear());
await pg.goto('http://localhost:4251/?r='+Date.now()+'#/mock',{waitUntil:'networkidle0'}); await wait(800);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>/Full simulation/.test(x.innerText)); c?.querySelector('button')?.click();}); await wait(900);
console.log('real full:', await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').title), '| items:', await pg.evaluate(()=>JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').itemIds?.length));
await b.close(); srv.close();
