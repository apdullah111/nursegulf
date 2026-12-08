import fs from 'fs';
import puppeteer from 'puppeteer-core';
const seed=fs.readFileSync('/tmp/seed.json','utf8');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'domcontentloaded',timeout:60000});
await pg.evaluate(s=>localStorage.setItem('ng.store.v2',s), seed);
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2500));
const d=await pg.evaluate(()=>{const raw=localStorage.getItem('ng.store.v2');const s=raw?JSON.parse(raw):null;
 return {keys:Object.keys(localStorage), answers:s?Object.keys(s.answers||{}).length:null, track:s?s.track:null,
   firstIds:Object.keys(s?.answers||{}).slice(0,3), bodyHas42:/\b42%/.test(document.body.innerText)};});
console.log(JSON.stringify(d));
await b.close();
