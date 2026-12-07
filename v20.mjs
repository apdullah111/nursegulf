import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4238);
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const want=['highlight','case_study','cloze','bowtie','matrix','mcq'];
const pick=[]; for(const t of want){const it=all.find(i=>i.track==='nclex'&&i.item_type===t); if(it) pick.push(it);}
const answers={};
for (const it of pick){
  if (it.item_type==='mcq'||it.item_type==='cloze'||it.item_type==='case_study') answers[it.id]=((it.correct_index??0)+1)%it.options.length;
  else if (it.item_type==='highlight') answers[it.id]=[(it.correct_indices[0]>=0? (it.correct_indices[0]+1)%it.options.length : 0)];
  else if (it.item_type==='matrix') answers[it.id]=[1,0,0];
  else if (it.item_type==='bowtie') answers[it.id]=[0,2,3,6,4,8];
}
const result={key:'r1',track:'nclex',title:'Full simulation',itemIds:pick.map(i=>i.id),answers,startedAt:Date.now()-3600e3,finishedAt:Date.now(),reason:'submitted'};
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4238/#/home',{waitUntil:'networkidle0'});
await pg.evaluate((r)=>{localStorage.clear();localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex'}));localStorage.setItem('ng.result.v2',JSON.stringify(r));},result);
await pg.goto('http://localhost:4238/?r='+Date.now()+'#/results',{waitUntil:'networkidle0'}); await wait(1000);
console.log('review present:', await pg.evaluate(()=>!!document.querySelector('.rv')), '| tabs:', await pg.evaluate(()=>[...document.querySelectorAll('.rv-tab')].map(t=>t.innerText.replace(/\n/g,' ')).join(' / ')));
const n=await pg.evaluate(()=>document.querySelectorAll('.rv-chip').length);
for (let k=0;k<n;k++){
  await pg.evaluate((k)=>document.querySelectorAll('.rv-chip')[k].click(),k); await wait(220);
  const d=await pg.evaluate(()=>({count:document.querySelector('.rv-count')?.innerText.replace(/\n/g,' '),
    verdict:document.querySelector('.rv-verdict')?.innerText.replace(/\n/g,' | ').slice(0,260),
    h4:[...document.querySelectorAll('.rv-why h4, .rv-others h4')].map(h=>h.innerText).join(' / '),
    opts:[...document.querySelectorAll('.iv-n')].slice(0,4).map(s=>s.innerText).join(' ')}));
  console.log('chip',k+1,JSON.stringify(d));
  if (k===0) await pg.screenshot({path:out+'review-nclex-1.png'});
}
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.rv-chip')].find(x=>/wrong/i.test(''));});
await pg.evaluate(()=>document.querySelector('.rv')?.scrollIntoView({block:'start'})); await wait(400);
await pg.screenshot({path:out+'review-nclex-desktop.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(1600);
await pg.evaluate(()=>document.querySelector('.rv')?.scrollIntoView({block:'start'})); await wait(500);
await pg.screenshot({path:out+'review-nclex-390.png'});
await b.close(); srv.close();
