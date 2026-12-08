import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage();
const widths=[920,1200,1250,1280,1366,1440,1500,1920];
const rows=[];
for(const w of widths){
  await p.setViewport({width:w,height:900});
  await p.goto(B+'/?cb=h'+w,{waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,1200));
  rows.push(await p.evaluate((w)=>{
    const si=document.querySelector('.ng-auth-user') || [...document.querySelectorAll('header button,header a')].find(e=>/sign in/i.test(e.textContent));
    const sw=document.querySelector('.track-switch');
    const more=document.querySelector('.nav-more');
    const r=e=>e?e.getBoundingClientRect():null;
    const siR=r(si), swR=r(sw), mR=r(more);
    const cs=more?getComputedStyle(more):null;
    const navBtns=[...document.querySelectorAll('.nav-d button')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({t:e.textContent.trim(),w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height)}));
    return {w, signInRight: siR?Math.round(siR.right):null, over: siR?Math.round(siR.right - window.innerWidth):null,
      signInH: siR?Math.round(siR.height):null,
      switchRight: swR?Math.round(swR.right):null, switchClipped: sw?sw.scrollWidth>Math.ceil(sw.clientWidth)+1:null,
      moreShown: cs?cs.display!=='none':null, moreRight: mR?Math.round(mR.right):null,
      docScroll: document.documentElement.scrollWidth, inner: window.innerWidth,
      hscroll: document.documentElement.scrollWidth>window.innerWidth,
      navCount: navBtns.length, minBtnH: Math.min(...navBtns.map(b=>b.h)), navLabels: navBtns.map(b=>b.t)};
  },w));
}
console.log(JSON.stringify(rows,null,0).replace(/\},\{/g,'},\n{'));
await b.close();
