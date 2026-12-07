import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4235);

const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
let gulf=[];
for (const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));const it=d.items||d;for(const i of it) if(i.track==='gulf'&&i.item_type==='mcq') gulf.push(i.id);}
gulf=gulf.slice(0,200);

const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const log=(...a)=>console.log(...a);

const answers={}, flags={};
for (let k=0;k<63;k++) if (k%2===0) answers[gulf[k]]=1;
for (const k of [1,7,22,63]) flags[gulf[k]]=true;
const state={key:'qa-'+Date.now(),track:'gulf',title:'Full simulation',itemIds:gulf,index:63,answers,flags,startedAt:Date.now(),deadline:Date.now()+120*60000,breakUsed:false,phase:'exam',part:0};

await pg.setViewport({width:1280,height:800});
await pg.goto('http://localhost:4235/#/home',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.evaluate((s)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf'}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},state);
await pg.goto('http://localhost:4235/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(500);
log('at question:', await pg.evaluate(()=>document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' / ')));

await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(500);
const m=await pg.evaluate(()=>{
  const p=document.querySelector('.sn-review'); const g=document.querySelector('.sn-grid');
  const cur=g?.querySelector('.sn-q.cur');
  const pr=p.getBoundingClientRect(), gr=g.getBoundingClientRect(), cr=cur?cur.getBoundingClientRect():null;
  return {panel:[Math.round(pr.left),Math.round(pr.top),Math.round(pr.width),Math.round(pr.height)],
    tiles:g?g.querySelectorAll('.sn-q').length:0,
    gridBox:[Math.round(gr.left),Math.round(gr.top),Math.round(gr.width),Math.round(gr.height)],
    scrollTop:g?Math.round(g.scrollTop):0, scrollH:g?g.scrollHeight:0, clientH:g?g.clientHeight:0,
    cur:cr?[Math.round(cr.top),Math.round(cr.bottom)]:null,
    cols:getComputedStyle(g).gridTemplateColumns.split(' ').length,
    docScroll:document.scrollingElement.scrollTop, bodyH:document.body.scrollHeight};
});
log('desktop review:', JSON.stringify(m));
await pg.screenshot({path:out+'review-desktop.png'});

// filtered view: attempted only
await pg.evaluate(()=>{const l=[...document.querySelectorAll('.sn-filter input')]; l[0].click();}); await wait(300);
await pg.screenshot({path:out+'review-filtered.png'});
await pg.evaluate(()=>document.querySelector('.sn-clear')?.click()); await wait(300);
log('after clear, review present:', await pg.evaluate(()=>!!document.querySelector('.sn-review')));

await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(1600);
log('after resize, review present:', await pg.evaluate(()=>!!document.querySelector('.sn-review')));
await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(700);
log('reopened on mobile:', await pg.evaluate(()=>!!document.querySelector('.sn-review')));
const m2=await pg.evaluate(()=>{
  const p=document.querySelector('.sn-review'); const g=document.querySelector('.sn-grid');
  const cur=g?.querySelector('.sn-q.cur');
  const pr=p.getBoundingClientRect(), gr=g.getBoundingClientRect(), cr=cur?cur.getBoundingClientRect():null;
  return {panel:[Math.round(pr.left),Math.round(pr.top),Math.round(pr.width),Math.round(pr.height)],
    tiles:g?g.querySelectorAll('.sn-q').length:0,
    gridBox:[Math.round(gr.left),Math.round(gr.top),Math.round(gr.width),Math.round(gr.height)],
    scrollTop:g?Math.round(g.scrollTop):0, cur:cr?[Math.round(cr.top),Math.round(cr.bottom)]:null,
    cols:getComputedStyle(g).gridTemplateColumns.split(' ').length,
    docW:document.documentElement.scrollWidth};
});
log('mobile review:', JSON.stringify(m2));
await pg.screenshot({path:out+'review-mobile.png'});

await b.close(); srv.close();
