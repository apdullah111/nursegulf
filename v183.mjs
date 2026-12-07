import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(Number(process.argv[4]||4511));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const PORT=Number(process.argv[4]||4511);
const out='/downloads/final2/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function page(w,h,track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded',timeout:60000}); await wait(1200);
  await pg.evaluate(t=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));},track);
  await pg.reload({waitUntil:'domcontentloaded',timeout:60000}); await wait(2500);
  return pg;
}
// case library count + seven sets
{
  const pg=await page(1280,900,'nclex');
  await pg.goto(`http://localhost:${PORT}/?c=9#/cases`,{waitUntil:'domcontentloaded',timeout:60000}); await wait(2200);
  const cards=await pg.evaluate(()=>[...document.querySelectorAll('.topic')].map(c=>({t:c.querySelector('h3')?.textContent, n:c.querySelector('.tag')?.textContent})));
  console.log('LIB count',cards.length,'six-screen',cards.filter(c=>/6 screens/.test(c.n||'')).length);
  await pg.screenshot({path:out+'library-d.png'});
  const ALL=['Hip fracture in an older adult awaiting surgery','Postpartum haemorrhage after vaginal birth','Alcohol withdrawal on a surgical ward','Anaphylaxis after a bee sting','Suspected pulmonary tuberculosis on a medical ward','Severe pre-eclampsia at 34 weeks','Below knee amputation and stump care'];
  const names=ALL.slice(Number(process.argv[2]||0), Number(process.argv[3]||ALL.length));
  for (const nm of names) {
    await pg.goto(`http://localhost:${PORT}/?c=${encodeURIComponent(nm)}#/cases`,{waitUntil:'domcontentloaded',timeout:60000}); await wait(1100);
    const open=await pg.evaluate((nm)=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent===nm); if(!c) return 'no-row'; c.click(); return 'ok';},nm);
    await wait(600);
    const detail=await pg.evaluate(()=>({h1:document.querySelector('h1')?.textContent||'', exhibits:document.querySelectorAll('.exhibit').length}));
    await pg.screenshot({path:out+'case-'+nm.split(' ')[0].toLowerCase()+'.png'});
    await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); b&&b.click();});
    await wait(1000);
    const b0=await pg.evaluate(()=>(document.querySelector('.ex-badge')||{}).textContent||'');
    // answer all six and submit
    for (let i=0;i<6;i++){
      await pg.evaluate(()=>{const li=document.querySelector('.ex-main .iv-opts li'); if(!li) return; const inp=li.querySelector('input'); (inp||li).click();});
      await wait(150);
      const lbl=await pg.evaluate(()=>{const b=document.querySelector('.ex-nav-btns .ex-btn.primary'); if(!b) return 'none'; const t=b.textContent.trim(); b.click(); return t;});
      await wait(320);
      if (/Submit/i.test(lbl)) { await wait(400); await pg.evaluate(()=>{const btns=[...document.querySelectorAll('button')].filter(x=>/^(Submit|Yes|Finish)/i.test(x.textContent.trim())); const last=btns[btns.length-1]; if(last) last.click();}); await wait(1200); break; }
    }
    const res=await pg.evaluate(()=>document.querySelector('main')?.textContent.replace(/\s+/g,' ').slice(0,90));
    console.log('CASE',nm,'|',open,'|',detail.h1,'exhibits',detail.exhibits,'| badge',b0,'|',res);
    await pg.evaluate(()=>{localStorage.removeItem('ng.exam.v2');});
  }
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
