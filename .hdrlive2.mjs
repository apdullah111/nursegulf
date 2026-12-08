import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage(); const rows=[]; const errs=[];
p.on('pageerror',e=>errs.push(String(e).slice(0,90)));
for(const w of [1250,1366,1500,1920]){
  await p.setViewport({width:w,height:900});
  await p.goto(B+'/practice/?cb=L'+w,{waitUntil:'domcontentloaded',timeout:25000});
  await new Promise(r=>setTimeout(r,1500));
  rows.push(await p.evaluate((w)=>{
    const si=document.querySelector('.ng-auth-user')||[...document.querySelectorAll('header button,header a')].find(e=>/sign in/i.test(e.textContent));
    const cont=document.querySelector('.top-in'), sw=document.querySelector('.track-switch');
    const r=e=>e?e.getBoundingClientRect():null; const siR=r(si),cR=r(cont);
    const vis=[...document.querySelectorAll('.nav-d button')].filter(e=>getComputedStyle(e).display!=='none');
    return {w,siRight:siR?Math.round(siR.right):null,contRight:cR?Math.round(cR.right):null,
      overVP:siR?Math.round(siR.right-window.innerWidth):null,overCont:(siR&&cR)?Math.round(siR.right-cR.right):null,
      switchClip:sw?sw.scrollWidth>Math.ceil(sw.clientWidth)+1:null,hscroll:document.documentElement.scrollWidth>window.innerWidth,
      nav:vis.map(e=>e.textContent.trim())};
  },w));
}
await p.setViewport({width:1366,height:900});
await p.goto(B+'/practice/?cb=Lkb',{waitUntil:'domcontentloaded',timeout:25000}); await new Promise(r=>setTimeout(r,1500));
await p.evaluate(()=>document.querySelector('.nav-more').focus());
await p.keyboard.press('Enter'); await new Promise(r=>setTimeout(r,500));
const kb={afterEnter:await p.evaluate(()=>({inSheet:!!document.querySelector('.more-sheet')?.contains(document.activeElement)}))};
for(let i=0;i<3;i++) await p.keyboard.press('Tab');
kb.afterTabs=await p.evaluate(()=>!!document.querySelector('.more-sheet')?.contains(document.activeElement));
await p.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,400));
kb.afterEsc=await p.evaluate(()=>({focus:(document.activeElement?.textContent||'').trim().slice(0,12),open:!!document.querySelector('.more-sheet')}));
await p.setViewport({width:390,height:844});
await p.goto(B+'/practice/?cb=L390',{waitUntil:'domcontentloaded',timeout:25000}); await new Promise(r=>setTimeout(r,1500));
const phone=await p.evaluate(()=>({tabbar:getComputedStyle(document.querySelector('.tabbar')).display,navD:getComputedStyle(document.querySelector('.nav-d')).display,hscroll:document.documentElement.scrollWidth>window.innerWidth}));
await p.screenshot({path:'/downloads/header-1366.png'});
console.log(JSON.stringify({rows,kb,phone,errs},null,0).replace(/\},\{/g,'},\n{'));
await b.close();
