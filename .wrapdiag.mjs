import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); await p.setViewport({width:320,height:800,isMobile:true,hasTouch:true});
await p.goto(B+'/events/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:45000});
await new Promise(r=>setTimeout(r,2000));
const d=await p.evaluate(()=>{
  const w=document.querySelector('main.wrap'); const cs=getComputedStyle(w);
  const chain=[]; let e=w;
  while(e && e!==document.documentElement){ const c=getComputedStyle(e); chain.push({el:e.tagName+'.'+(e.className||'').toString().split(' ').slice(0,2).join('.'), w:Math.round(e.getBoundingClientRect().width), cssW:c.width, minW:c.minWidth, maxW:c.maxWidth, pad:c.paddingLeft+'/'+c.paddingRight, display:c.display, grid:c.gridTemplateColumns}); e=e.parentElement; }
  const body=getComputedStyle(document.body);
  return {chain, bodyMinW:body.minWidth, bodyW:Math.round(document.body.getBoundingClientRect().width)};
});
console.log(JSON.stringify(d,null,1).slice(0,1600));
await b.close();
