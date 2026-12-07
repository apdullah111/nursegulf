import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4282);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots20/';
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4282/#/scholarships',{waitUntil:'networkidle0'}); await wait(700);
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(i,'Nursing Practice'); i.dispatchEvent(new Event('input',{bubbles:true}));}); await wait(500);
console.log('close-deadline cards:',await pg.evaluate(()=>[...document.querySelectorAll('.sch-card')].map(c=>c.innerText.replace(/\n/g,' | ').slice(0,220))));
await pg.screenshot({path:out+'sch-close-1280.png'});
// group by country with a funding filter that empties some countries
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(i,''); i.dispatchEvent(new Event('input',{bubbles:true}));}); await wait(300);
await pg.evaluate(()=>[...document.querySelectorAll('.fund-pill')].find(e=>/Fully funded/.test(e.innerText))?.click()); await wait(300);
await pg.evaluate(()=>[...document.querySelectorAll('.sch-group button')].find(b=>b.innerText==='Country')?.click()); await wait(400);
console.log('empty-country note:',await pg.evaluate(()=>document.querySelector('.sch-h.muted')?.parentElement?.innerText.replace(/\n/g,' | ').slice(0,300)));
await pg.screenshot({path:out+'sch-country-full-1280.png'});
await b.close(); srv.close();
