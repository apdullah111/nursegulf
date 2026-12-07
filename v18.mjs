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
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const answers={}, flags={};
for (let k=0;k<100;k++) if (k%3!==0) answers[gulf[k]]=2;
for (const k of [3,17,44,99]) flags[gulf[k]]=true;
const state={key:'qa-'+Date.now(),track:'gulf',title:'Full simulation',itemIds:gulf,index:99,answers,flags,startedAt:Date.now(),deadline:Date.now()+120*60000,breakUsed:false,phase:'exam',part:0};
await pg.setViewport({width:1280,height:520});
await pg.goto('http://localhost:4236/#/home',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.evaluate((s)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf'}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},state);
await pg.goto('http://localhost:4236/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(500);
await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(600);
const m=await pg.evaluate(()=>{
  const g=document.querySelector('.sn-grid'); const cur=g.querySelector('.sn-q.cur');
  const gr=g.getBoundingClientRect(), cr=cur.getBoundingClientRect();
  return {tiles:g.querySelectorAll('.sn-q').length, scrollTop:Math.round(g.scrollTop), scrollH:g.scrollHeight, clientH:g.clientHeight,
    curVisible: cr.top>=gr.top-1 && cr.bottom<=gr.bottom+1, cur:[Math.round(cr.top),Math.round(cr.bottom)], grid:[Math.round(gr.top),Math.round(gr.bottom)]};
});
console.log('short viewport, Q100:', JSON.stringify(m));
await pg.screenshot({path:out+'review-short-q100.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-circ')[1]?.click()); await wait(200);
await pg.evaluate(()=>document.querySelector('.sn-rail-scroll .sn-q')?.click()); await wait(300);
await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(500);
console.log('after Q1 reopen:', JSON.stringify(await pg.evaluate(()=>{const g=document.querySelector('.sn-grid');const c=g.querySelector('.sn-q.cur');const gr=g.getBoundingClientRect(),cr=c.getBoundingClientRect();return {scrollTop:Math.round(g.scrollTop),curVisible:cr.top>=gr.top-1&&cr.bottom<=gr.bottom+1};})));
await b.close(); srv.close();
