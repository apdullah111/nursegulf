import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
await pg.goto(B+'/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:45000});
const t0=Date.now();
const clicked=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button,a')].find(e=>/Start practising|Start practicing/i.test(e.textContent));if(!b)return null;b.click();return b.textContent.trim();});
for(let i=0;i<8;i++){await new Promise(r=>setTimeout(r,500));
  const s=await pg.evaluate(()=>({url:location.pathname,overlay:!!document.querySelector('.ng-overlay:not([hidden])'),chip:(document.querySelector('.ng-free')||{}).textContent||null,
    disabled:[...document.querySelectorAll('button')].filter(e=>e.disabled&&!/ng-/.test(e.className)).map(e=>e.textContent.trim().slice(0,18)).slice(0,3)}));
  console.log((Date.now()-t0)+'ms',JSON.stringify(s));}
await pg.screenshot({path:'/downloads/practice-signedout-390.png'});
await b.close();
