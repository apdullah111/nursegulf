import fs from 'fs';
import puppeteer from 'puppeteer-core';
const seed=fs.readFileSync('/tmp/seed.json','utf8');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2000));
const res=await pg.evaluate(s=>{
  localStorage.setItem('ng.store.v2',s);
  window.dispatchEvent(new StorageEvent('storage',{key:'ng.store.v2',newValue:s}));
  window.dispatchEvent(new Event('ng:progress'));
  return Object.keys(JSON.parse(localStorage.getItem('ng.store.v2')).answers).length;
}, seed);
await new Promise(r=>setTimeout(r,2500));
const m=await pg.evaluate(()=>({kept:Object.keys(JSON.parse(localStorage.getItem('ng.store.v2')).answers).length,
  areas:[...document.querySelectorAll('.ana-area')].map(li=>{const tr=li.querySelector('.ana-track'),fill=li.querySelector('.ana-fill'),mark=li.querySelector('.ana-mark');
    const trr=tr.getBoundingClientRect(),fr=fill.getBoundingClientRect(),mr=mark?mark.getBoundingClientRect():null;
    return {n:li.querySelector('.ana-area-name').textContent, nums:li.querySelector('.ana-area-nums').innerText.replace(/\s+/g,' '),
      fill:Math.round(fr.width/trr.width*100), mark:mr?Math.round((mr.left-trr.left)/trr.width*100):null};})}));
console.log('after set:',res, JSON.stringify(m));
await b.close();
