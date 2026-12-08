import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/forms/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1500));
const m=await pg.evaluate(()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
  wide:[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>document.documentElement.clientWidth+1).slice(0,6).map(e=>e.tagName+'.'+(e.className||'')+' r='+Math.round(e.getBoundingClientRect().right)),
  h1:document.querySelector('h1')?.textContent, rows:document.querySelectorAll('.fg-row,tr').length, manifest:!!document.querySelector('a[href="manifest.json"]')}));
console.log(JSON.stringify(m));
await pg.screenshot({path:'/downloads/forms-390-top.png'});
await pg.evaluate(()=>window.scrollTo(0,1400)); await new Promise(r=>setTimeout(r,400));
await pg.screenshot({path:'/downloads/forms-390-mid.png'});
await b.close();
