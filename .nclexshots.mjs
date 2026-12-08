import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
for (const w of [390,1280]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:900,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:8821/nursegulf/pathway/nclex/',{waitUntil:'networkidle2',timeout:40000});
  await new Promise(r=>setTimeout(r,1200));
  await pg.screenshot({path:`/downloads/nclex-top-${w}.png`});
  const info=await pg.evaluate(()=>({tables:document.querySelectorAll('table').length,
    each:[...document.querySelectorAll('table')].map((t,i)=>({i,clientW:t.clientWidth,scrollW:t.scrollWidth,rows:t.rows.length,over:t.scrollWidth>t.clientWidth+1})),
    bodyOver:document.documentElement.scrollWidth>document.documentElement.clientWidth}));
  console.log('W'+w, JSON.stringify(info));
  const hs=await pg.$$('table');
  for (let i=0;i<Math.min(hs.length,6);i++){ try{ await hs[i].screenshot({path:`/downloads/nclex-t${i}-${w}.png`}); }catch(e){ console.log('shotfail',i); } }
  await pg.close();
}
await b.close();
