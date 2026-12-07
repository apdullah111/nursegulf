import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4237);
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const gulf=all.filter(i=>i.track==='gulf'&&i.item_type==='mcq').slice(0,8);
const nclex=all.filter(i=>i.track==='nclex').slice(0,10);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const mk=(items,track)=>({key:'qa-'+Date.now(),track,title:track==='gulf'?'Full simulation':'Full simulation',itemIds:items.map(i=>i.id),index:0,answers:{},flags:{},startedAt:Date.now(),deadline:Date.now()+120*60000,breakUsed:false,phase:'exam',part:0});
const clickNext=()=>pg.evaluate(()=>[...document.querySelectorAll('.sn-btn')].find(b=>/^Next/.test(b.textContent.trim()))?.click());
const pick=(k)=>pg.evaluate((k)=>document.querySelectorAll('.sn-opt-box')[k]?.click(),k);
const wrongIdx=(i)=>((i.correct_index??0)+1)%(i.options.length||4);

async function run(items,track){
  await pg.setViewport({width:1280,height:900});
  await pg.goto('http://localhost:4237/#/home',{waitUntil:'networkidle0'});
  await pg.evaluate(()=>localStorage.clear());
  const st=mk(items,track);
  await pg.evaluate((s,t)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:t}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},st,track);
  await pg.goto('http://localhost:4237/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
  await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(400);
  // during the exam there must be no reveal classes anywhere
  const leak=await pg.evaluate(()=>document.querySelectorAll('.sn .ok, .sn .bad, .sn .iv-opt.ok').length);
  console.log(track,'reveal leaks in exam:',leak);
  const half=Math.ceil(items.length/2);
  // block 1
  for (let k=0;k<half;k++){
    const it=items[k];
    if (k===0) await pick(it.correct_index??0);
    else if (k===1) await pick(wrongIdx(it));
    else if (k===2) await pick(wrongIdx(it));
    // rest left blank
    if (k<half-1) { await clickNext(); await wait(120); }
  }
  await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(300);
  await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(300);
  await pg.evaluate(()=>{const x=document.querySelectorAll('.sn-dlg-btn'); x[x.length-1]?.click();}); await wait(500);
  // break -> next
  await clickNext(); await wait(500);
  // block 2: answer everything, one wrong
  const n2=items.length-half;
  for (let k=0;k<n2;k++){
    const it=items[half+k];
    await pick(k===0?wrongIdx(it):(it.correct_index??0));
    if (k<n2-1) { await clickNext(); await wait(120); }
  }
  await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(300);
  await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(300);
  await pg.evaluate(()=>{const x=document.querySelectorAll('.sn-dlg-btn'); x[x.length-1]?.click();}); await wait(600);
  await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(900);
  const info=await pg.evaluate(()=>({
    route: location.hash,
    hasReview: !!document.querySelector('.rv'),
    count: document.querySelector('.rv-count')?.innerText.replace(/\n/g,' '),
    tabs: [...document.querySelectorAll('.rv-tab')].map(t=>t.innerText.replace(/\n/g,' ')),
    verdict: document.querySelector('.rv-verdict')?.innerText.replace(/\n/g,' | '),
    wrongH4: [...document.querySelectorAll('.rv-why h4')].map(h=>h.innerText),
    chips: document.querySelectorAll('.rv-chip').length,
  }));
  console.log(track,'results:',JSON.stringify(info));
  await pg.evaluate(()=>document.querySelector('.rv')?.scrollIntoView({block:'start'})); await wait(500);
  return info;
}

const g=await run(gulf,'gulf');
await pg.screenshot({path:out+'review-wrong-desktop.png'});
await pg.evaluate(()=>document.querySelector('.rv')?.scrollIntoView({block:'start'})); await wait(300);
await pg.screenshot({path:out+'review-wrong-full.png',fullPage:true});

await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(1500);
await pg.evaluate(()=>document.querySelector('.rv')?.scrollIntoView({block:'start'})); await wait(600);
await pg.screenshot({path:out+'review-wrong-390.png'});
console.log('390 review present:', await pg.evaluate(()=>!!document.querySelector('.rv')), 'count:', await pg.evaluate(()=>document.querySelector('.rv-count')?.innerText.replace(/\n/g,' ')));

await b.close(); srv.close();
