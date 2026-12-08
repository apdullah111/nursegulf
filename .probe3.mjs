import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5189, B=`http://localhost:${PORT}/nursegulf/mock/`;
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
const dump=await p.evaluate(()=>{
  const nc=document.querySelector('.nc');
  const kids=[...nc.querySelectorAll('*')].slice(0,45).map(e=>e.tagName.toLowerCase()+(e.className?'.'+String(e.className).split(' ').slice(0,2).join('.'):''));
  return {kids, html:nc.innerHTML.slice(0,700)};
});
console.log(JSON.stringify(dump,null,1).slice(0,2000));
await b.close(); try{dev.kill('SIGTERM');}catch{}
