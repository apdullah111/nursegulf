import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const PORT=Number(process.argv[4]||4791);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]; let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final3/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
await pg.setViewport({width:1280,height:900});
await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded'}); await wait(900);
await pg.evaluate(()=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
await pg.reload({waitUntil:'domcontentloaded'}); await wait(2200);
const idx=Number(process.argv[2]||4), tag=process.argv[3]||'new';
await pg.goto(`http://localhost:${PORT}/?p=${idx}#/cases`,{waitUntil:'domcontentloaded'}); await wait(1500);
const title=await pg.evaluate((i)=>{const c=document.querySelectorAll('.grid-t .topic')[i]; const t=c.querySelector('h3').textContent; c.click(); return t;}, idx);
await wait(500);
await pg.screenshot({path:`${out}gcase-${tag}-detail.png`});
await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); btn.click();});
await wait(1500);
console.log('START', title, '|', await pg.evaluate(()=>(document.querySelector('.ex-badge')||{}).textContent));
await pg.screenshot({path:`${out}gcase-${tag}-screen1.png`});
for (let i=0;i<8;i++){
  await pg.evaluate(()=>{const li=document.querySelector('.ex-main .iv-opts li'); if(li){const inp=li.querySelector('input'); (inp||li).click();}});
  await wait(200);
  const lbl=await pg.evaluate(()=>{const bt=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!bt) return 'none'; const t=bt.textContent.trim(); bt.click(); return t;});
  await wait(400);
  if (/Submit/i.test(lbl)) {
    await wait(300);
    await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();});
    await wait(1500); break;
  }
}
const res=await pg.evaluate(()=>({hash:location.hash, txt:(document.querySelector('main')||document.body).innerText.replace(/\s+/g,' ').slice(0,220)}));
console.log('RESULT', JSON.stringify(res));
await pg.screenshot({path:`${out}gcase-${tag}-result.png`});
console.log('ERRORS',JSON.stringify(errs.slice(0,3)));
await b.close(); srv.close();
