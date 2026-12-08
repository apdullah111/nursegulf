import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setRequestInterception(true);
pg.on('request',r=>{const u=r.url(); if(/forms\.css/.test(u)) r.continue({url:u+(u.includes('?')?'&':'?')+'cb='+Date.now()}); else r.continue();});
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/forms/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1200));
const m=await pg.evaluate(()=>{const a=document.querySelector('.fg-dl');const cs=a?getComputedStyle(a):null;const r=a?a.getBoundingClientRect():null;
 return {scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,
  dlWidth:r?Math.round(r.width):null, dlHeight:r?Math.round(r.height):null, display:cs?cs.display:null, radius:cs?cs.borderRadius:null, bg:cs?cs.backgroundColor:null};});
console.log(JSON.stringify(m));
const box=await pg.evaluate(()=>{const a=document.querySelector('.fg-dl');a.scrollIntoView({block:'center'});return true;});
await new Promise(r=>setTimeout(r,600));
await pg.screenshot({path:'/downloads/forms-390-button.png'});
await b.close();
