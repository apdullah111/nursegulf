import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:8824/nursegulf/pathway/nclex/',{waitUntil:'networkidle2',timeout:40000});
await new Promise(r=>setTimeout(r,1200));
const m=await pg.evaluate(()=>{
  const res=[];
  document.querySelectorAll('.pw-tablewrap').forEach((w,i)=>{
    const t=w.querySelector('table'); if(!t) return;
    const r=t.getBoundingClientRect(), wr=w.getBoundingClientRect();
    res.push({i,wrapClientW:w.clientWidth,wrapScrollW:w.scrollWidth,scrolls:w.scrollWidth>w.clientWidth+1,tableW:Math.round(r.width),tableRight:Math.round(r.right),wrapRight:Math.round(wr.right)});
  });
  return res;
});
console.log(JSON.stringify(m));
const t8=await pg.evaluate(()=>{const w=document.querySelectorAll('.pw-tablewrap')[8];const r=w.getBoundingClientRect();window.scrollBy(0,r.top-80);return w.scrollWidth-w.clientWidth;});
await new Promise(r=>setTimeout(r,500));
await pg.screenshot({path:'/downloads/nclex-t8-390-full.png'});
console.log('t8 maxScroll',t8);
await b.close();
