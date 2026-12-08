import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage();
await p.setViewport({width:390,height:844,deviceScaleFactor:1});
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)));
const out={};
await p.goto(B+'/cases/',{waitUntil:'networkidle2'});
await new Promise(r=>setTimeout(r,2500));
out.gulfList=await p.evaluate(()=>{
  const cards=[...document.querySelectorAll('.grid-t .topic')];
  return {n:cards.length, titles:cards.slice(0,4).map(c=>c.querySelector('h3')?.textContent), sub:document.querySelector('main h1 + p, h1 + p')?.textContent, body:(document.body.innerText||'').slice(0,220)};
});
await p.screenshot({path:'/downloads/cases-gulf-390.png'});
if(out.gulfList.n){
  await p.evaluate(()=>document.querySelectorAll('.grid-t .topic')[0].click());
  await new Promise(r=>setTimeout(r,1200));
  out.open=await p.evaluate(()=>({h1:document.querySelector('h1')?.textContent, sub:(document.querySelector('h1 + p')?.textContent||'').slice(0,80), screens:document.querySelectorAll('.steps .step').length, cta:[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>/Practise this case/.test(t))[0]||null, exhibits:document.querySelectorAll('.exhibit').length}));
  await p.screenshot({path:'/downloads/cases-open-390.png'});
  out.openText=(await p.evaluate(()=>document.body.innerText)).slice(0,300);
}
// switch to NCLEX via the menu
out.menu=await p.evaluate(()=>{const bs=[...document.querySelectorAll('button')].map(b=>(b.getAttribute('aria-label')||b.textContent||'').trim());return bs.filter(t=>/menu|Menu/i.test(t)).slice(0,3);});
const clicked=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(b=>/menu/i.test(b.getAttribute('aria-label')||''));if(b){b.click();return true}return false});
await new Promise(r=>setTimeout(r,600));
const sw=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(b=>/NCLEX-RN/.test(b.textContent));if(b){b.click();return b.textContent.trim()}return null});
await new Promise(r=>setTimeout(r,800));
await p.goto(B+'/cases/',{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2000));
out.nclexList=await p.evaluate(()=>({n:document.querySelectorAll('.grid-t .topic').length, first:[...document.querySelectorAll('.grid-t .topic h3')].slice(0,3).map(h=>h.textContent)}));
await p.screenshot({path:'/downloads/cases-nclex-390.png'});
// gulf mock picker case option
await p.goto(B+'/',{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1500));
const back=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(b=>/menu/i.test(b.getAttribute('aria-label')||''));if(b){b.click();return true}return false});
await new Promise(r=>setTimeout(r,500));
const sw2=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(b=>/Saudi SNLE/.test(b.textContent));if(b){b.click();return true}return false});
await new Promise(r=>setTimeout(r,600));
await p.goto(B+'/mock/',{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2500));
out.gulfMock=await p.evaluate(()=>({caseOpt:[...document.querySelectorAll('button,li,div')].map(e=>e.textContent||'').filter(t=>/^Case study set/.test(t.trim())).slice(0,3), body:(document.body.innerText||'').slice(0,400)}));
await p.screenshot({path:'/downloads/mock-gulf-390.png'});
out.errs=errs.slice(0,5); out.switched={clicked,sw,back,sw2};
console.log(JSON.stringify(out,null,1));
await b.close();
