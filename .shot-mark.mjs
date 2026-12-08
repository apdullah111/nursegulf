import fs from 'fs';
import puppeteer from 'puppeteer-core';
const seed=fs.readFileSync('/tmp/seed.json','utf8');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'domcontentloaded',timeout:60000});
await pg.evaluate(s=>localStorage.setItem('ng.store.v2',s), seed);
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await pg.evaluate(()=>window.scrollTo(0,600));
await new Promise(r=>setTimeout(r,2500));
const m=await pg.evaluate(()=>{
  const areas=[...document.querySelectorAll('.ana-area')].map(li=>{
    const tr=li.querySelector('.ana-track'), fill=li.querySelector('.ana-fill'), mark=li.querySelector('.ana-mark');
    const trr=tr.getBoundingClientRect(), fr=fill.getBoundingClientRect(), mr=mark?mark.getBoundingClientRect():null;
    return {name:li.querySelector('.ana-area-name')?.textContent, nums:li.querySelector('.ana-area-nums')?.innerText.replace(/\s+/g,' '),
      trackW:Math.round(trr.width), fillPct:Math.round((fr.width/trr.width)*100), markPct:mr?Math.round(((mr.left-trr.left)/trr.width)*100):null,
      markW:mr?Math.round(mr.width):null, markColor:mark?getComputedStyle(mark).backgroundColor:null,
      markH:mr?Math.round(mr.height):null, trackH:Math.round(trr.height)};
  });
  return {areas, scrollWidth:document.documentElement.scrollWidth};
});
console.log(JSON.stringify(m,null,1));
const card=await pg.$('.ana-card--wide');
if(card) await card.screenshot({path:'/downloads/ana-mark-before-390.png'});
await b.close();
