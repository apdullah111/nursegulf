/* Next-gen item types inside the NCLEX driver: cloze, highlight, matrix, bowtie.
 *
 * These four run through the shared ItemView, and the driver decides which presentation an item
 * gets. Reaching a specific item type needs the dev-only ?item= hook (App.tsx), because a drawn
 * simulation is random and walking 150 items to reach a bowtie would make this suite slower than
 * the thing it tests. So this suite runs against `vite dev`, not the built dist, and starts it
 * itself. The two gate scripts are blocked at the request layer: this tests the exam shells, not
 * the account gate, and it must not need a stubbed copy of the app to do it.
 */
import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5179;
const B=`http://localhost:${PORT}/nursegulf/mock/`;
const dev=spawn('npx',['vite','--port',String(PORT),'--strictPort'],{stdio:'ignore',detached:false});
process.on('exit',()=>{try{dev.kill('SIGTERM');}catch{}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch(`http://localhost:${PORT}/nursegulf/mock/`);if(r.ok)break;}catch{}await sleep(500);}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const out=[]; const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);
const p=await b.newPage(); await p.setViewport({width:1280,height:900});
await p.setRequestInterception(true);
p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
p.on('pageerror',e=>console.log('PAGEERROR:',String(e).slice(0,200)));
const fresh=async(q)=>{
  await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
  await p.goto(B+q,{waitUntil:'networkidle2'});await sleep(1200);
  for(let i=0;i<40;i++){const ready=await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');return !!btn&&!btn.disabled;});if(ready)return;await sleep(250);}
};
const start=async()=>{await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');if(btn)btn.click();});await sleep(1600);};

const CASES=[
  ['cloze','nclex-0009',q=>q.ivSelect>0&&q.ncOpt===0],
  ['highlight','nclex-0746',q=>q.hlSeg>2&&q.ncOpt===0],
  ['matrix','nclex-0008',q=>q.matrix>0&&q.matrixRows>0&&q.ncOpt===0],
  ['bowtie','nclex-0007',q=>q.bowtie>0&&q.btSlot>0&&q.ncOpt===0],
];
for(const [label,id,want] of CASES){
  await fresh('?item='+id); await start();
  const q=await p.evaluate(()=>({
    nc:!!document.querySelector('.nc'),
    title:document.querySelector('.nc-title')?.innerText.replace(/\n/g,' '),
    counter:document.querySelector('.nc-count')?.textContent,
    next:!!document.querySelector('.nc-next'), pause:document.querySelector('.nc-pause')?.textContent,
    sn:!!document.querySelector('.sn'), snRail:!!document.querySelector('.sn-rail'),
    ncOpt:document.querySelectorAll('.nc-opt').length,
    ivSelect:document.querySelectorAll('.nc .iv-select').length,
    hlSeg:document.querySelectorAll('.nc .iv-hl-seg').length,
    matrix:document.querySelectorAll('.nc .iv-matrix').length,
    matrixRows:document.querySelectorAll('.nc .iv-matrix tbody tr').length,
    bowtie:document.querySelectorAll('.nc .iv-bowtie, .nc .bt-diagram').length,
    btSlot:document.querySelectorAll('.nc .bt-slot').length,
    instr:document.querySelector('.nc .iv-instr')?.innerText.replace(/\s+/g,' ').slice(0,90),
    mainOverflow:(()=>{const m=document.querySelector('.nc-main');return m?m.scrollWidth>m.clientWidth+1:null;})(),
    docOverflow:document.documentElement.scrollWidth>window.innerWidth+1,
    font:getComputedStyle(document.querySelector('.nc')).fontFamily.split(',')[0],
    ink:getComputedStyle(document.querySelector('.nc')).color,
  }));
  ok(`${label}: item renders its own widget inside the driver`, want(q), JSON.stringify({ivSelect:q.ivSelect,hlSeg:q.hlSeg,matrix:q.matrix,rows:q.matrixRows,bowtie:q.bowtie,btSlot:q.btSlot,ncOpt:q.ncOpt}));
  ok(`${label}: shell chrome untouched`, q.nc&&q.next&&q.pause==='Pause and exit'&&/of \d+$/.test(q.counter||'')&&!q.sn&&!q.snRail, JSON.stringify({counter:q.counter,pause:q.pause,title:q.title}));
  ok(`${label}: no horizontal overflow`, q.mainOverflow===false&&q.docOverflow===false, JSON.stringify({main:q.mainOverflow,doc:q.docOverflow}));
  ok(`${label}: inherits the driver type`, /Tahoma/.test(q.font)&&q.ink==='rgb(0, 0, 0)', JSON.stringify({font:q.font,ink:q.ink,instr:q.instr}));
  await p.screenshot({path:`/downloads/exam-interface/nextgen-${label}.png`});
}

// matrix and bowtie actually record an answer, and Next accepts it
await fresh('?item=nclex-0008,nclex-0875'); await start();
await p.evaluate(()=>{document.querySelectorAll('.nc .iv-cell')[0]?.click();});
await sleep(300);
const m1=await p.evaluate(()=>({checked:document.querySelectorAll('.nc .iv-cell input:checked').length}));
await p.evaluate(()=>{document.querySelector('.nc-next')?.click();});
await sleep(700);
const m2=await p.evaluate(()=>({counter:document.querySelector('.nc-count')?.textContent,guard:document.querySelector('.nc-dlg-hd')?.textContent?.trim()||null}));
ok('matrix: a cell records a selection and Next advances', m1.checked===1&&m2.counter==='2 of 2'&&!m2.guard, JSON.stringify({m1,m2}));

await fresh('?item=nclex-0007,nclex-0875'); await start();
await p.evaluate(()=>{document.querySelectorAll('.nc .bt-chip')[0]?.click();});
await sleep(400);
const b1=await p.evaluate(()=>({filled:document.querySelectorAll('.nc .bt-slot.filled').length,used:document.querySelectorAll('.nc .bt-chip.used').length}));
await p.evaluate(()=>{document.querySelector('.nc-next')?.click();});
await sleep(700);
const b2=await p.evaluate(()=>({counter:document.querySelector('.nc-count')?.textContent,guard:document.querySelector('.nc-dlg-hd')?.textContent?.trim()||null}));
ok('bowtie: a chip fills a slot and Next advances', b1.filled===1&&b2.counter==='2 of 2'&&!b2.guard, JSON.stringify({b1,b2}));

// the four widgets hold together at the user's phone width
await p.setViewport({width:360,height:800});
for(const [label,id,want] of CASES){
  await fresh('?item='+id); await start();
  const q=await p.evaluate(()=>({
    doc:document.documentElement.scrollWidth>window.innerWidth+1,
    main:(()=>{const m=document.querySelector('.nc-main');return m?m.scrollWidth>m.clientWidth+1:null;})(),
    ivSelect:document.querySelectorAll('.nc .iv-select').length,
    hlSeg:document.querySelectorAll('.nc .iv-hl-seg').length,
    matrix:document.querySelectorAll('.nc .iv-matrix').length,
    matrixRows:document.querySelectorAll('.nc .iv-matrix tbody tr').length,
    bowtie:document.querySelectorAll('.nc .iv-bowtie, .nc .bt-diagram').length,
    btSlot:document.querySelectorAll('.nc .bt-slot').length,
    wrapScroll:(()=>{const w=document.querySelector('.nc .iv-matrix-wrap');return w?w.scrollWidth>w.clientWidth+1:null;})(),
    nextRight:(()=>{const n=document.querySelector('.nc-next');return n?Math.round(n.getBoundingClientRect().right):null;})(),
  }));
  ok(`${label} at 360: fits without sideways scrolling`, q.doc===false&&q.main===false&&(want({...q,ncOpt:0})), JSON.stringify(q));
  await p.screenshot({path:`/downloads/exam-interface/nextgen-${label}-360.png`});
}
await p.setViewport({width:1280,height:900});

// a single-answer item is untouched: the measured numbered rows, no shared presentation
await fresh('?item=nclex-0875'); await start();
const mcq=await p.evaluate(()=>({opt:document.querySelectorAll('.nc-opt').length,iv:document.querySelectorAll('.nc .iv-opts, .nc .iv-stem, .nc .iv-instr').length,stem:!!document.querySelector('.nc-stem')}));
ok('single-answer item still uses the measured shell markup', mcq.opt>=4&&mcq.iv===0&&mcq.stem, JSON.stringify(mcq));
await p.screenshot({path:'/downloads/exam-interface/nextgen-mcq-control.png'});

// answering a next-gen item satisfies Next, and the following item is a normal one
await fresh('?item=nclex-0009,nclex-0875'); await start();
await p.evaluate(()=>{document.querySelectorAll('.nc .iv-select').forEach(s=>{if(s.options.length>1){s.value=s.options[1].value;s.dispatchEvent(new Event('change',{bubbles:true}));}});});
await sleep(400);
await p.evaluate(()=>{document.querySelector('.nc-next')?.click();});
await sleep(700);
const after=await p.evaluate(()=>({counter:document.querySelector('.nc-count')?.textContent,guard:document.querySelector('.nc-dlg-hd')?.textContent?.trim()||null,opt:document.querySelectorAll('.nc-opt').length}));
ok('answering a cloze item satisfies Next and advances to the next item', after.counter==='2 of 2'&&!after.guard&&after.opt>=4, JSON.stringify(after));

// a next-gen item left unanswered still trips Response Required
await fresh('?item=nclex-0746'); await start();
await p.evaluate(()=>{document.querySelector('.nc-next')?.click();});
await sleep(600);
const g=await p.evaluate(()=>({hd:document.querySelector('.nc-dlg-hd')?.textContent?.trim(),bd:document.querySelector('.nc-dlg-bd p')?.textContent.trim().replace(/\s+/g,' ')}));
ok('unanswered highlight item still raises Response Required', g.hd==='Response Required', JSON.stringify(g));

console.log(out.join('\n'));
const f=out.filter(x=>x.startsWith('FAIL')).length;
console.log(`\n${out.length-f}/${out.length} passed`);
await b.close();
try{dev.kill('SIGTERM');}catch{}
process.exit(f?1:0);
