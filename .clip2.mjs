import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:8823/nursegulf/pathway/nclex/',{waitUntil:'networkidle2',timeout:40000});
await new Promise(r=>setTimeout(r,1200));
const m=await pg.evaluate(()=>{
  const t=[...document.querySelectorAll('table')][2];
  const wrap=t.parentElement;
  const td=t.querySelector('td');
  const th=t.querySelector('th');
  const r=t.getBoundingClientRect(), wr=wrap.getBoundingClientRect(), tdr=td.getBoundingClientRect();
  window.scrollBy(0, r.top-80);
  return {tableLeft:Math.round(r.left),wrapLeft:Math.round(wr.left),wrapScrollLeft:wrap.scrollLeft,tdLeft:Math.round(tdr.left),
    tdPad:getComputedStyle(td).paddingLeft, thText:th&&th.textContent, tdText:td.textContent.slice(0,24),
    wrapClientW:wrap.clientWidth, wrapScrollW:wrap.scrollWidth, tableW:Math.round(r.width)};
});
console.log(JSON.stringify(m));
await new Promise(r=>setTimeout(r,600));
await pg.screenshot({path:'/downloads/nclex-money-390-full.png'});
const s=await pg.evaluate(()=>{const w=document.querySelectorAll('.pw-tablewrap')[2];w.scrollLeft=0;return {scrollLeft:w.scrollLeft, maxScroll:w.scrollWidth-w.clientWidth};});
console.log(JSON.stringify(s));
await b.close();
