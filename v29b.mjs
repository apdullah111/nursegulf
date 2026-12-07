import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4256);
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const matrix=all.filter(i=>i.item_type==='matrix');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
const answers={}; for(const it of matrix){answers[it.id]=(it.interaction?.rows||[]).map(r=>r.correct_column);}
const st={key:'qa-'+Date.now(),track:'nclex',title:'Matrix key check',itemIds:matrix.map(i=>i.id),index:0,answers,flags:{},startedAt:Date.now(),deadline:Date.now()+180*60000,breakUsed:false,phase:'exam',part:0};
await pg.setViewport({width:1280,height:900});
await pg.goto('http://localhost:4256/#/home',{waitUntil:'networkidle0'});
await pg.evaluate(()=>localStorage.clear());
await pg.evaluate((s)=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex'}));localStorage.setItem('ng.exam.v2',JSON.stringify(s));},st);
await pg.goto('http://localhost:4256/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(1000);
const dump=async(tag)=>console.log(tag, JSON.stringify(await pg.evaluate(()=>({
  route:location.hash,
  finish:!!document.querySelector('.sn-finish'),
  btns:[...document.querySelectorAll('.sn-btn,.sn-dlg-btn,.ex-btn,button')].map(b=>b.className+':'+b.innerText.replace(/\n/g,' ')).slice(0,14),
  txt:document.body.innerText.replace(/\n/g,' | ').slice(0,300)
}))));
await dump('start');
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-btn.primary')].find(x=>/^Next/.test(x.innerText.trim())); b?.click();}); await wait(300);
for(let k=0;k<5;k++){ await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-btn.primary')].find(x=>/^Next/.test(x.innerText.trim())); b?.click();}); await wait(200); }
await dump('at-last');
await pg.evaluate(()=>{const b=[...document.querySelectorAll('.ex-btn.primary')].find(x=>/Submit exam/.test(x.innerText)); b?.click();}); await wait(600);
await dump('dialog');
await pg.evaluate(()=>{const row=document.querySelector('.ex-dialog-row'); const b=[...(row?row.querySelectorAll('.ex-btn.primary'):[])].find(x=>/Submit exam/.test(x.innerText)); b?.click();}); await wait(1500);
await dump('after-submit');
console.log('RESULT', await pg.evaluate(()=>localStorage.getItem('ng.result.v2')?.slice(0,200)));

await b.close(); srv.close();
