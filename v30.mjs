import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4258);
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const matrix=all.filter(i=>i.item_type==='matrix');
console.log('matrix items:',matrix.length, matrix.map(i=>i.id).join(' '));
const keys=matrix.map(i=>({id:i.id, rows:(i.interaction?.rows||[]).map(r=>r.correct_column), hasCI:'correct_index' in i, hasCIs:'correct_indices' in i}));
console.log('keys:',JSON.stringify(keys));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const out='/downloads/shots16/'; fs.mkdirSync(out,{recursive:true});

function mkState(flip){
  const answers={};
  for(const it of matrix){
    const rows=(it.interaction?.rows||[]);
    answers[it.id]=rows.map(r=>r.correct_column);
  }
  if(flip) answers[matrix[2].id]=answers[matrix[0].id].map((c,i)=> i===0 ? (c+1)%((matrix[2].interaction.columns||[]).length||3) : c);
  return {key:'qa-mx-'+Date.now(),track:'nclex',title:'Matrix key check',itemIds:matrix.map(i=>i.id),index:0,answers,flags:{},startedAt:Date.now(),deadline:Date.now()+180*60000,breakUsed:false,phase:'exam',part:0};
}

async function run(flip,label){
  await pg.setViewport({width:1280,height:900});
  await pg.goto('http://localhost:4258/#/home',{waitUntil:'networkidle0'});
  await pg.evaluate(()=>localStorage.clear());
  const st=mkState(flip);
  await pg.evaluate((s)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex'}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},st);
  await pg.goto('http://localhost:4258/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(900);
  console.log(label,'exam shell:',await pg.evaluate(()=>document.querySelector('.ex-shell')?.className||'none'));
  for(let k=0;k<matrix.length-1;k++){ await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-btn.primary')].find(x=>/^Next/.test(x.innerText.trim())); b?.click();}); await wait(200); }
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-btn.primary')].find(x=>/Submit exam/.test(x.innerText)); b?.click();}); await wait(500);
  await pg.evaluate(()=>{const row=document.querySelector('.ex-dialog-row'); const b=[...(row?row.querySelectorAll('.ex-btn.primary'):[])].find(x=>/Submit exam/.test(x.innerText)); b?.click();}); await wait(1400);
  const info=await pg.evaluate(()=>({
    route:location.hash,
    tabs:[...document.querySelectorAll('.rv-tab')].map(t=>t.innerText.replace(/\n/g,' ')),
    count:document.querySelector('.rv-count')?.innerText.replace(/\n/g,' '),
    verdict:document.querySelector('.res-verdict,.rv-verdict')?.innerText.replace(/\n/g,' '),
    scoreLine:[...document.querySelectorAll('.res-num,.res-sub,.res-score')].map(e=>e.innerText.replace(/\n/g,' ')).slice(0,4),
    body:document.body.innerText.replace(/\n/g,' | ').slice(0,260),
    score:[...document.querySelectorAll('.res-score,.rv-score,.sn-score')].map(e=>e.innerText.replace(/\n/g,' ')),
  }));
  console.log(label,JSON.stringify(info));
  return info;
}

const a=null;
const c=await run(true,'one-row-flipped-no-legacy-fields');
await pg.screenshot({path:out+'matrix-flipped.png'});
// open the wrong item and look at the row-by-row block
const opened=await pg.evaluate(()=>{
  const wrongTab=[...document.querySelectorAll('.rv-tab')].find(t=>/wrong/i.test(t.innerText)); wrongTab?.click();
  return !!wrongTab;
});
await wait(600);
await pg.evaluate(()=>{const c=document.querySelectorAll('.rv-chip')[0]; c?.click();}); await wait(600);
const rowsTxt=await pg.evaluate(()=>({
  rowsBlock:document.querySelectorAll('.rv-rows .rv-row, .rv-row').length,
  rowPicks:[...document.querySelectorAll('.rv-row-pick')].map(e=>e.innerText.replace(/\n/g,' ')),
  h4:[...document.querySelectorAll('.rv-why h4')].map(e=>e.innerText),
}));
console.log('wrong item detail:',JSON.stringify(rowsTxt),'wrongTabClicked:',opened);
await pg.evaluate(()=>{const h=[...document.querySelectorAll('.rv-why h4')].find(x=>/ROW BY ROW/i.test(x.innerText)); h?.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:out+'matrix-rows-1280.png',fullPage:false});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(1200);
await pg.evaluate(()=>{const h=[...document.querySelectorAll('.rv-why h4')].find(x=>/ROW BY ROW/i.test(x.innerText)); h?.scrollIntoView({block:'center'});}); await wait(500);
await pg.screenshot({path:out+'matrix-rows-390.png'});
await pg.evaluate(()=>window.scrollBy(0,320)); await wait(400);
await pg.screenshot({path:out+'matrix-notes-390.png'});
await b.close(); srv.close();
