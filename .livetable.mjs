import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
for (const w of [390,1280]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:844,isMobile:w<500,hasTouch:w<500});
  await pg.goto('https://apdullah111.github.io/nursegulf/pathway/nclex/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,1500));
  const m=await pg.evaluate(()=>[...document.querySelectorAll('.pw-tablewrap')].map(wr=>({s:wr.scrollWidth>wr.clientWidth+1,w:wr.clientWidth})));
  console.log('live W'+w, JSON.stringify(m));
  await pg.close();
}
await b.close();
