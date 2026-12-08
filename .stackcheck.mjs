import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
for (const w of [390,1280]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:844,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:8825/nursegulf/pathway/nclex/',{waitUntil:'networkidle2',timeout:40000});
  await new Promise(r=>setTimeout(r,1000));
  const m=await pg.evaluate(()=>[...document.querySelectorAll('.pw-tablewrap')].map((wr,i)=>{const t=wr.querySelector('table');const r=t.getBoundingClientRect();return {i,scrolls:wr.scrollWidth>wr.clientWidth+1,wrapW:wr.clientWidth,tableW:Math.round(r.width),disp:getComputedStyle(t).display};}));
  console.log('W'+w, JSON.stringify(m));
  if (w===390) { await pg.evaluate(()=>{const wr=document.querySelectorAll('.pw-tablewrap')[8];const r=wr.getBoundingClientRect();window.scrollBy(0,r.top-80);}); }
  else { await pg.evaluate(()=>{const wr=document.querySelectorAll('.pw-tablewrap')[8];const r=wr.getBoundingClientRect();window.scrollBy(0,r.top-120);}); }
  await new Promise(r=>setTimeout(r,500));
  await pg.screenshot({path:`/downloads/nclex-t8-${w}-stacked.png`});
  await pg.close();
}
await b.close();
