import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await pg.evaluate(()=>{const c=document.querySelector('.ana-card--wide'); if(c) c.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,3000));
const m=await pg.evaluate(()=>({marks:document.querySelectorAll('.ana-mark').length, areas:document.querySelectorAll('.ana-area').length,
  pill:document.querySelector('.ana-pill')?.textContent, tracks:[...document.querySelectorAll('.ana-track')].map(t=>Math.round(t.getBoundingClientRect().width)),
  scrollWidth:document.documentElement.scrollWidth, entry:[...document.scripts].map(s=>s.src).filter(Boolean).map(u=>u.split('/').pop())[0]}));
console.log(JSON.stringify(m));
const card=await pg.$('.ana-card--wide'); if(card) await card.screenshot({path:'/downloads/ana-nomark-390.png'});
const card2=await pg.$('.ana-card--wide');
await pg.setViewport({width:1200,height:900,deviceScaleFactor:1});
await pg.evaluate(()=>window.scrollTo(0,0));
await new Promise(r=>setTimeout(r,1500));
const m2=await pg.evaluate(()=>({marks:document.querySelectorAll('.ana-mark').length, sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth}));
console.log('1200:',JSON.stringify(m2));
await b.close();
