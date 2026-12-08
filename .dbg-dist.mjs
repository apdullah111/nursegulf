import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5182, B=`http://localhost:${PORT}/nursegulf/mock/`;
const dev=spawn('npx',['vite','preview','--port',String(PORT),'--strictPort'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch(B);if(r.ok)break;}catch{}await sleep(500);}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); await p.setViewport({width:1280,height:900});
p.on('console',m=>console.log('CONSOLE',m.type(),m.text().slice(0,160)));
p.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,200)));
p.on('requestfailed',r=>console.log('REQFAIL',r.url().slice(0,120),r.failure()?.errorText));
await p.setRequestInterception(true);
p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
const resp=await p.goto(B+'?item=nclex-0746',{waitUntil:'networkidle2'}); await sleep(2000);
console.log('STATUS',resp.status(),'URL',p.url());
console.log('topic cards', await p.evaluate(()=>document.querySelectorAll('.topic').length));
console.log('text head', (await p.evaluate(()=>document.body.innerText)).slice(0,300).replace(/\n+/g,' | '));
await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');btn?.click();});
await sleep(2500);
console.log('after start: .nc', await p.evaluate(()=>document.querySelectorAll('.nc').length), 'iv-select', await p.evaluate(()=>document.querySelectorAll('.nc .iv-select').length), 'seg', await p.evaluate(()=>document.querySelectorAll('.nc .iv-hl-seg').length));
console.log('url now', p.url());
console.log('body head', (await p.evaluate(()=>document.body.innerText)).slice(0,400).replace(/\n+/g,' | '));
await b.close(); try{dev.kill('SIGTERM');}catch{}
