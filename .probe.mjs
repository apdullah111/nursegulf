import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5187, B=`http://localhost:${PORT}/nursegulf/mock/`;
const dev=spawn('npx',['vite','preview','--port',String(PORT),'--strictPort'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch(B);if(r.ok)break;}catch{}await sleep(500);}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); await p.setViewport({width:1280,height:900});
await p.setRequestInterception(true);
p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
await p.goto(B,{waitUntil:'networkidle2'}); await sleep(1000);
await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');btn?.click();});
await sleep(1600);
console.log("COUNTS",JSON.stringify(await p.evaluate(()=>({
  nc:document.querySelectorAll('.nc').length,
  ivopt:document.querySelectorAll('.iv-opt').length,
  ncivopt:document.querySelectorAll('.nc .iv-opt').length,
  radios:document.querySelectorAll('.iv-opt input[type=radio]').length,
  next:document.querySelectorAll('.nc-next').length,
  nextDisabled:document.querySelector('.nc-next')?.disabled,
  btns:[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(Boolean).slice(0,12),
  examKey:Object.keys(localStorage)
}))));
// click first option, see if next enables
await p.evaluate(()=>{document.querySelector('.iv-opt')?.click();});
await sleep(600);
console.log("COUNTS",JSON.stringify(await p.evaluate(()=>({sel:document.querySelectorAll('.iv-opt.sel').length, nextDisabled:document.querySelector('.nc-next')?.disabled, pos:(document.body.innerText.match(/(\d+) of (\d+)/)||[]).slice(1)})));
await p.evaluate(()=>document.querySelector('.nc-next')?.click());
await sleep(700);
console.log('after next', await p.evaluate(()=>({pos:(document.body.innerText.match(/(\d+) of (\d+)/)||[]).slice(1), id:(JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').itemIds||[])[JSON.parse(localStorage.getItem('ng.exam.v2')||'{}').index]})));
await b.close(); try{dev.kill('SIGTERM');}catch{}
