import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5183, B=`http://localhost:${PORT}/nursegulf/mock/`;
const dev=spawn('npx',['vite','preview','--port',String(PORT),'--strictPort'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch(B);if(r.ok)break;}catch{}await sleep(500);}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); await p.setViewport({width:1280,height:900});
await p.setRequestInterception(true);
p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
await p.goto(B,{waitUntil:'networkidle2'}); await sleep(1200);
await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');btn?.click();});
await sleep(1500);
const shape=await p.evaluate(()=>{
  const raw=localStorage.getItem('ng.exam.v2'); if(!raw) return {none:true};
  const s=JSON.parse(raw); const o={keys:Object.keys(s)};
  if(Array.isArray(s.items)) { o.itemsLen=s.items.length; o.item0keys=Object.keys(s.items[0]||{}); o.item0=JSON.stringify(s.items[0]).slice(0,300); }
  o.cur=s.cur ?? s.index ?? null;
  return o;
});
console.log('EXAM STORE', JSON.stringify(shape,null,1));
// walk to first highlight view and report its position + item id if discoverable
let found=null;
for(let i=0;i<150;i++){
  const st=await p.evaluate(()=>({seg:document.querySelectorAll('.nc .iv-hl-seg').length, sel:document.querySelectorAll('.nc .iv-select').length, mat:document.querySelectorAll('.nc .iv-matrix').length, bt:document.querySelectorAll('.nc .bt-chip').length, pos:(document.body.innerText.match(/(\d+) of 150/)||[])[1]}));
  if(st.seg>0){found={i,...st};break;}
  await p.evaluate(()=>document.querySelector('.nc-next')?.click());
  await sleep(220);
}
console.log('first highlight at', JSON.stringify(found));
if(found){
  const cur=await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('ng.exam.v2'));const i=s.cur??s.index;const it=(s.items||[])[i];return {i, id:it&&it.id, type:it&&it.item_type, keys:it?Object.keys(it):null, correct:it&&(it.correct_indices||it.correctIndices||null)};});
  console.log('current item', JSON.stringify(cur).slice(0,400));
}
await b.close(); try{dev.kill('SIGTERM');}catch{}
