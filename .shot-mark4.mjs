import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2500));
const m=await pg.evaluate(()=>{
  const li=[...document.querySelectorAll('.ana-area')].find(x=>/Maternal/.test(x.textContent));
  const fill=li.querySelector('.ana-fill'), mark=li.querySelector('.ana-mark'), tr=li.querySelector('.ana-track');
  fill.style.transition='none'; fill.style.transform='scaleX(0.42)';
  const trr=tr.getBoundingClientRect(), mr=mark.getBoundingClientRect();
  return {track:Math.round(trr.width), fillEnd:Math.round((fill.getBoundingClientRect().right-trr.left)/trr.width*100),
    markAt:Math.round((mr.left-trr.left)/trr.width*100), markW:Math.round(mr.width), markH:Math.round(mr.height),
    trackH:Math.round(trr.height), markColor:getComputedStyle(mark).backgroundColor, gapPx:Math.round(mr.left-fill.getBoundingClientRect().right)};
});
console.log(JSON.stringify(m));
const li=await pg.$('.ana-area:nth-child(2)');
const card=await pg.$('.ana-card--wide');
if(card) await card.screenshot({path:'/downloads/ana-mark-now-390.png'});
await b.close();
