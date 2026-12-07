import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const STAGE=process.argv[2]||'all';
const PORT=Number(process.argv[3]||4711);
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final3/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function page(track,w=1280,h=900){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,80));});
  await pg.setViewport({width:w,height:h});
  await pg.goto(`http://localhost:${PORT}/#/`,{waitUntil:'domcontentloaded',timeout:60000}); await wait(1000);
  await pg.evaluate(t=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));},track);
  await pg.reload({waitUntil:'domcontentloaded',timeout:60000}); await wait(2200);
  return pg;
}
// ---- data level: bank integrity
if (STAGE==='all'||STAGE==='data') {
  const pg=await page('gulf');
  const data=await pg.evaluate(async()=>{
    const idx=await (await fetch('bank/index.json')).json();
    const files=idx.files||idx;
    const items=new Map(); const cases=new Map();
    for (const f of files){ const d=await (await fetch('bank/'+f)).json();
      (d.items||[]).forEach(i=>items.set(i.id,i));
      (d.cases||[]).forEach(c=>cases.set(c.case_id||c.id,c)); }
    const its=[...items.values()];
    const byCase=new Map();
    its.forEach(i=>{ if(i.case_id){ if(!byCase.has(i.case_id)) byCase.set(i.case_id,[]); byCase.get(i.case_id).push(i);} });
    const orphan=[...byCase.keys()].filter(k=>!cases.has(k));
    const track=(t)=>({total:its.filter(i=>i.track===t).length,
      nonCase:its.filter(i=>i.track===t&&!i.case_id).length,
      caseItems:its.filter(i=>i.track===t&&i.case_id).length});
    const lib=(t)=>[...cases.values()].filter(c=>(byCase.get(c.case_id)||[]).some(i=>i.track===t)).length;
    return {files:files.length, items:its.length, cases:cases.size,
      tracks:{gulf:track('gulf'),nclex:track('nclex')},
      orphan, libGulf:lib('gulf'), libNclex:lib('nclex'),
      casesWithNoItems:[...cases.values()].filter(c=>!(byCase.get(c.case_id)||[]).length).map(c=>c.case_id),
      screensByTrack:{gulf:[...cases.values()].filter(c=>(byCase.get(c.case_id)||[]).some(i=>i.track==='gulf')).map(c=>(byCase.get(c.case_id)||[]).length),
                      nclex:[...new Set([...cases.values()].filter(c=>(byCase.get(c.case_id)||[]).some(i=>i.track==='nclex')).map(c=>(byCase.get(c.case_id)||[]).length))]}};
  });
  console.log('DATA', JSON.stringify(data));
  await pg.close();
}
// ---- UI counts + library per track
if (STAGE==='all'||STAGE==='ui') for (const t of ['gulf','nclex']) {
  const pg=await page(t);
  const home=await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent);
  await pg.goto(`http://localhost:${PORT}/?a=1#/learn`,{waitUntil:'domcontentloaded'}); await wait(1500);
  const secs=await pg.evaluate(()=>[...document.querySelectorAll('.grid-t .topic')].map(x=>({n:x.querySelector('h3')?.textContent,t:x.querySelector('.tag')?.textContent})));
  const sum=secs.filter(s=>/items/.test(s.t)).reduce((a,s)=>a+parseInt(s.t),0);
  await pg.goto(`http://localhost:${PORT}/?a=2#/mock`,{waitUntil:'domcontentloaded'}); await wait(1500);
  const mockline=await pg.evaluate(()=>[...document.querySelectorAll('.sec .sub, .sub')].map(x=>x.textContent).find(t=>/bank holds/.test(t))||'');
  await pg.goto(`http://localhost:${PORT}/?a=3#/cases`,{waitUntil:'domcontentloaded'}); await wait(1800);
  const lib=await pg.evaluate(()=>({sub:document.querySelector('.sub')?.textContent, n:document.querySelectorAll('.grid-t .topic').length,
    tags:[...new Set([...document.querySelectorAll('.grid-t .topic .tag')].map(x=>x.textContent))], titles:[...document.querySelectorAll('.grid-t .topic h3')].map(x=>x.textContent)}));
  await pg.screenshot({path:out+'library-'+t+'.png'});
  console.log('UI',t,'home=',home,'| studySum=',sum,'| cards=',JSON.stringify(secs.map(s=>s.t)),'| mock=',mockline,'| lib=',JSON.stringify({sub:lib.sub,n:lib.n,tags:lib.tags}));
  console.log('LIBTITLES',t,JSON.stringify(lib.titles));
  await pg.close();
}
// ---- startability of every set in both tracks
if (STAGE==='all'||STAGE==='start') for (const t of (process.argv[4]?[process.argv[4]]:['gulf','nclex'])) {
  const pg=await page(t);
  await pg.goto(`http://localhost:${PORT}/?s=1#/cases`,{waitUntil:'domcontentloaded'}); await wait(1600);
  const titles=await pg.evaluate(()=>[...document.querySelectorAll('.grid-t .topic h3')].map(x=>x.textContent));
  let ok=0, bad=[];
  for (let i=0;i<titles.length;i++){
    await pg.goto(`http://localhost:${PORT}/?s=${i+2}#/cases`,{waitUntil:'domcontentloaded'}); await wait(700);
    const r=await pg.evaluate(async(i)=>{
      const cards=[...document.querySelectorAll('.grid-t .topic')];
      const c=cards[i]; if(!c) return {err:'no card '+i};
      c.click(); await new Promise(r=>setTimeout(r,250));
      const h1=document.querySelector('h1')?.textContent||'';
      const btn=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||''));
      if(!btn) return {h1, err:'no practise button'};
      btn.click(); await new Promise(r=>setTimeout(r,700));
      const badge=(document.querySelector('.ex-badge')||{}).textContent||'';
      const hasOpts=!!document.querySelector('.ex-main .iv-opts li');
      localStorage.removeItem('ng.exam.v2');
      return {h1, badge, hasOpts};
    }, i);
    if (r.badge && /Screen 1 of \d/.test(r.badge) && r.hasOpts) ok++; else bad.push({i, t:titles[i], r});
  }
  console.log('STARTABLE',t,ok+'/'+titles.length,'bad=',JSON.stringify(bad.slice(0,4)));
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,5)));
await b.close(); srv.close();
