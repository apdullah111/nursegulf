import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage();
const rows=[];
for(const w of [920,1200,1250,1280,1366,1440,1500,1920]){
  await p.setViewport({width:w,height:900});
  await p.goto(B+'/practice/?cb=h'+w,{waitUntil:'domcontentloaded',timeout:15000});
  await new Promise(r=>setTimeout(r,900));
  rows.push(await p.evaluate((w)=>{
    const si=document.querySelector('.ng-auth-user') || [...document.querySelectorAll('header button,header a')].find(e=>/sign in/i.test(e.textContent));
    const sw=document.querySelector('.track-switch'), more=document.querySelector('.nav-more'), cont=document.querySelector('.top-in');
    const r=e=>e?e.getBoundingClientRect():null;
    const siR=r(si), swR=r(sw), mR=r(more), cR=r(cont);
    const cs=more?getComputedStyle(more):null;
    const vis=[...document.querySelectorAll('.nav-d button')].filter(e=>getComputedStyle(e).display!=='none');
    return {w, signInRight:siR?Math.round(siR.right):null, containerRight:cR?Math.round(cR.right):null,
      overViewport: siR?Math.round(siR.right-window.innerWidth):null, overContainer: (siR&&cR)?Math.round(siR.right-cR.right):null,
      signInH: siR?Math.round(siR.height):null, switchClipped: sw?sw.scrollWidth>Math.ceil(sw.clientWidth)+1:null,
      moreShown: cs?cs.display!=='none':null, hscroll: document.documentElement.scrollWidth>window.innerWidth,
      navVisible: vis.map(e=>e.textContent.trim()), minTapH: Math.min(...vis.map(e=>Math.round(e.getBoundingClientRect().height)))};
  },w));
}
console.log(JSON.stringify(rows,null,0).replace(/\},\{/g,'},\n{'));
await b.close();
