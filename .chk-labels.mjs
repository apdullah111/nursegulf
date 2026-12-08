import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
for (const w of [390,1200]) {
  await pg.setViewport({width:w,height:900,isMobile:w<500,hasTouch:w<500,deviceScaleFactor:1});
  await pg.goto('https://apdullah111.github.io/nursegulf/forms/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,900));
  const m=await pg.evaluate(()=>{const tds=[...document.querySelectorAll('.pw-table tr:nth-child(2) td')];
    return {cells:tds.length, labels:tds.map(td=>({l:td.getAttribute('data-label'), b:getComputedStyle(td,'::before').content.slice(0,24)})),
      sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth};});
  console.log(w, JSON.stringify(m));
}
await b.close();
