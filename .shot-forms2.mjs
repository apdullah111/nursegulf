import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
const fails=[];
pg.on('response',r=>{if(r.status()>=400) fails.push(r.status()+' '+r.url().replace('https://apdullah111.github.io/nursegulf',''));});
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/forms/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1500));
const m=await pg.evaluate(()=>{const d=document.documentElement;const t=document.querySelector('table');
 return {scrollWidth:d.scrollWidth,clientWidth:d.clientWidth,tableRight:t?Math.round(t.getBoundingClientRect().right):null,
  bodyFont:getComputedStyle(document.body).fontFamily.slice(0,40), h1Font:getComputedStyle(document.querySelector('h1')).fontFamily.slice(0,40)};});
console.log(JSON.stringify({...m,failed:fails}));
await pg.screenshot({path:'/downloads/forms-390-styled-top.png'});
await pg.evaluate(()=>window.scrollTo(0,900)); await new Promise(r=>setTimeout(r,400));
await pg.screenshot({path:'/downloads/forms-390-styled-table.png'});
await b.close();
