import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4231);

// 200 gulf mcq ids straight from the bank
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
let gulf=[];
for (const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));const it=d.items||d;for(const i of it) if(i.track==='gulf'&&i.item_type==='mcq') gulf.push(i.id);}
gulf=gulf.slice(0,200);

const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
const out='/downloads/shots14/'; fs.mkdirSync(out,{recursive:true});
await pg.setViewport({width:1280,height:800});
await pg.goto('http://localhost:4231/#/home',{waitUntil:'networkidle0'});
await pg.evaluate((ids)=>{
  localStorage.clear();
  const now=Date.now();
  localStorage.setItem('ng.store.v2', JSON.stringify({track:'gulf'}));
  localStorage.setItem('ng.exam.v2', JSON.stringify({key:'qa-'+now,track:'gulf',title:'Full simulation',itemIds:ids,index:0,answers:{},flags:{},startedAt:now,deadline:now+120*60000,breakUsed:false,phase:'exam',part:0}));
}, gulf);
await pg.reload({waitUntil:'networkidle0'}); await wait(1200);
await pg.screenshot({path:out+'a-intro.png'});

// start the test
await pg.evaluate(()=>document.querySelector('.sn-btn.next.wide')?.click()); await wait(500);
await pg.screenshot({path:out+'b-question1.png'});

// answer a couple, flag, then look at the state
await pg.evaluate(()=>{const o=document.querySelectorAll('.sn-opt-box'); o[1]?.click();});
await wait(200);
await pg.evaluate(()=>document.querySelector('.sn-flag')?.click()); await wait(200);
await pg.evaluate(()=>document.querySelectorAll('.sn-btn')[1]?.click()); await wait(300); // Next
await pg.evaluate(()=>{const o=document.querySelectorAll('.sn-opt-box'); o[2]?.click();}); await wait(300);
await pg.screenshot({path:out+'c-question2-answered.png'});

// section review
await pg.evaluate(()=>document.querySelectorAll('.sn-ic')[1]?.click()); await wait(400);
await pg.screenshot({path:out+'d-section-review.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-circ')[1]?.click()); await wait(200);

// finish section, step 1 and 2
await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(400);
await pg.screenshot({path:out+'e-confirm-section-1.png'});
await pg.evaluate(()=>document.querySelectorAll('.sn-dlg-btn')[0]?.click()); await wait(400);
await pg.screenshot({path:out+'f-confirm-section-2.png'});
await pg.evaluate(()=>{const b=document.querySelectorAll('.sn-dlg-btn'); b[b.length-1]?.click();}); await wait(600);
await pg.screenshot({path:out+'g-break.png'});

// resume block 2
await pg.evaluate(()=>document.querySelector('.sn-btn.next')?.click()); await wait(600);
await pg.screenshot({path:out+'h-block2.png'});

// finish test
await pg.evaluate(()=>document.querySelector('.sn-finish')?.click()); await wait(400);
await pg.screenshot({path:out+'i-confirm-test-1.png'});
await pg.evaluate(()=>{const b=document.querySelectorAll('.sn-dlg-btn'); b[0]?.click();}); await wait(400);
await pg.screenshot({path:out+'j-confirm-test-2.png'});
await pg.evaluate(()=>{const b=document.querySelectorAll('.sn-dlg-btn'); b[b.length-1]?.click();}); await wait(600);
await pg.screenshot({path:out+'k-end.png'});

// mobile
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.evaluate((ids)=>{
  const now=Date.now();
  localStorage.setItem('ng.exam.v2', JSON.stringify({key:'qa2-'+now,track:'gulf',title:'Full simulation',itemIds:ids,index:3,answers:{[ids[3]]:1},flags:{},startedAt:now,deadline:now+90*60000,breakUsed:false,phase:'exam',part:0}));
}, gulf);
await pg.reload({waitUntil:'networkidle0'}); await wait(900);
await pg.screenshot({path:out+'l-mobile-question.png'});
await b.close(); srv.close(); console.log('done');
