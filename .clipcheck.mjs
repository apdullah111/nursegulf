import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:8822/nursegulf/pathway/nclex/',{waitUntil:'networkidle2',timeout:40000});
await new Promise(r=>setTimeout(r,1200));
const info=await pg.evaluate(()=>{
  const out=[];
  [...document.querySelectorAll('table')].forEach((t,i)=>{
    const r=t.getBoundingClientRect();
    let clip=null,a=t.parentElement;
    while(a&&a!==document.body){const cs=getComputedStyle(a);
      if(/hidden|auto|scroll/.test(cs.overflowX)||/hidden|auto|scroll/.test(cs.overflow)){
        const ar=a.getBoundingClientRect();
        clip={el:a.tagName+'.'+String(a.className).slice(0,18),ox:cs.overflowX,left:Math.round(ar.left),right:Math.round(ar.right),cutsLeft:ar.left>r.left-1};
        break;}
      a=a.parentElement;}
    out.push({i,left:Math.round(r.left),right:Math.round(r.right),w:Math.round(r.width),clip,text:t.innerText.slice(0,30).replace(/\n/g,' ')});
  });
  return {out};
});
console.log(JSON.stringify(info));
const found=await pg.evaluate(()=>{
  const t=[...document.querySelectorAll('table')].find(x=>/EGP|10,200|IELTS/i.test(x.innerText));
  if(!t) return null; const r=t.getBoundingClientRect(); window.scrollBy(0,r.top-90); return t.innerText.slice(0,40).replace(/\n/g,' ');
});
await new Promise(r=>setTimeout(r,600));
await pg.screenshot({path:'/downloads/nclex-money-390-viewport.png'});
console.log('money:',JSON.stringify(found));
await b.close();
