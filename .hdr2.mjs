import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage(); const rows=[]; const errs=[];
p.on('pageerror',e=>errs.push(String(e).slice(0,100)));
for(const w of [920,1200,1250,1280,1366,1440,1500,1920]){
  await p.setViewport({width:w,height:900});
  await p.goto(B+'/practice/?cb=h'+w,{waitUntil:'domcontentloaded',timeout:20000});
  await new Promise(r=>setTimeout(r,900));
  rows.push(await p.evaluate((w)=>{
    const si=document.querySelector('.ng-auth-user')||[...document.querySelectorAll('header button,header a')].find(e=>/sign in/i.test(e.textContent));
    const sw=document.querySelector('.track-switch'),more=document.querySelector('.nav-more'),cont=document.querySelector('.top-in');
    const r=e=>e?e.getBoundingClientRect():null; const siR=r(si),cR=r(cont);
    const vis=[...document.querySelectorAll('.nav-d button')].filter(e=>getComputedStyle(e).display!=='none');
    return {w,siRight:siR?Math.round(siR.right):null,contRight:cR?Math.round(cR.right):null,
      overVP:siR?Math.round(siR.right-window.innerWidth):null, overCont:(siR&&cR)?Math.round(siR.right-cR.right):null,
      switchClip:sw?sw.scrollWidth>Math.ceil(sw.clientWidth)+1:null,
      more:more?getComputedStyle(more).display!=='none':null, nav:vis.map(e=>e.textContent.trim()),
      hscroll:document.documentElement.scrollWidth>window.innerWidth};
  },w));
}
// keyboard test at 1280
await p.setViewport({width:1280,height:900});
await p.goto(B+'/practice/?cb=kb',{waitUntil:'domcontentloaded',timeout:20000});
await new Promise(r=>setTimeout(r,900));
const kb={};
await p.evaluate(()=>document.querySelector('.nav-more').focus());
kb.focused=await p.evaluate(()=>document.activeElement?.textContent?.trim());
await p.keyboard.press('Enter'); await new Promise(r=>setTimeout(r,500));
kb.afterEnter=await p.evaluate(()=>{const d=[...document.querySelectorAll('[role=dialog],.more-sheet,.sheet,.ng-menu')].filter(e=>!e.hidden&&e.getBoundingClientRect().height>0);return {open:d.length, active:(document.activeElement?.textContent||'').trim().slice(0,24), inSheet: d.some(x=>x.contains(document.activeElement)), items: d[0]?[...d[0].querySelectorAll('button,a')].map(e=>e.textContent.trim()).slice(0,10):[]}});
for(let i=0;i<4;i++) await p.keyboard.press('Tab');
kb.afterTabs=await p.evaluate(()=>({active:(document.activeElement?.textContent||'').trim().slice(0,24)}));
await p.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,400));
kb.afterEsc=await p.evaluate(()=>({active:(document.activeElement?.textContent||'').trim().slice(0,24), stillOpen:[...document.querySelectorAll('[role=dialog],.more-sheet,.sheet')].filter(e=>!e.hidden&&e.getBoundingClientRect().height>0).length}));
// phone checks
const phones=[];
for(const w of [390,768]){
  await p.setViewport({width:w,height:844});
  await p.goto(B+'/practice/?cb=p'+w,{waitUntil:'domcontentloaded',timeout:20000});
  await new Promise(r=>setTimeout(r,900));
  phones.push(await p.evaluate((w)=>({w,tabbar:getComputedStyle(document.querySelector('.tabbar')).display,navD:getComputedStyle(document.querySelector('.nav-d')).display,hscroll:document.documentElement.scrollWidth>window.innerWidth,moreVisible:document.querySelector('.nav-more')?getComputedStyle(document.querySelector('.nav-more')).display:null}),w));
}
console.log(JSON.stringify({rows,kb,phones,errs},null,0).replace(/\},\{/g,'},\n{'));
await b.close();
