import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5190, B=`http://localhost:${PORT}/nursegulf/mock/`;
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
await sleep(1500);
const bank=await p.evaluate(async()=>{const idx=await (await fetch('/nursegulf/bank/index.json')).json();const all={};for(const f of (idx.files||[])){if(f==='_fixtures.json')continue;const d=await (await fetch('/nursegulf/bank/'+f)).json();for(const it of (Array.isArray(d)?d:(d.items||[])))all[it.id]=it;}return all;});
const st=async()=>p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('ng.exam.v2')||'{}');return {i:s.index,id:(s.itemIds||[])[s.index]};});
for(let step=0;step<40;step++){
  const s=await st(); const it=bank[s.id];
  if(!it){console.log('no bank item',JSON.stringify(s));break;}
  const t=it.item_type;
  const mark=await p.evaluate(()=>({opts:document.querySelectorAll('.nc .nc-opt').length,sel:document.querySelectorAll('.nc select').length,hl:document.querySelectorAll('.nc [class*=hl-]').length,mat:document.querySelectorAll('.nc [class*=matrix]').length,chips:document.querySelectorAll('.nc [class*=chip]').length,classes:[...new Set([...document.querySelectorAll('.nc-body *')].map(e=>String(e.className)).filter(c=>c&&c!=='[object SVGAnimatedString]'))].slice(0,18)}));
  if(t!=='mcq'||step<2) console.log('step',step,t,JSON.stringify(s),JSON.stringify(mark));
  if(t!=='mcq'){ break; }
  const ci=(it.correct_indices||[])[0]??0;
  await p.evaluate((ci)=>{const o=document.querySelectorAll('.nc .nc-opt');if(o[ci])o[ci].click();},ci);
  await sleep(150);
  const adv=await p.evaluate(()=>{const n=document.querySelector('.nc-next')||[...document.querySelectorAll('button')].find(b=>/^Next$/i.test(b.textContent.trim()));if(!n||n.disabled)return false;n.click();return true;});
  if(!adv){console.log('next blocked at step',step,'type',t);break;}
  await sleep(200);
}
await b.close(); try{dev.kill('SIGTERM');}catch{}
