import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
// 1. perf on the entry route at 390
const p1=await b.newPage(); await p1.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const reqs=[]; p1.on('request',r=>{ if(/\.js(\?|$)/.test(r.url())) reqs.push(r.url()); });
const t0=Date.now();
await p1.goto(B+'/practice/?cb='+Date.now(),{waitUntil:'domcontentloaded',timeout:45000});
const firstQ = await p1.waitForFunction(()=>!!document.querySelector('.iv-hl-seg, .iv-opt, .iv-stem'),{timeout:20000}).then(()=>Date.now()-t0).catch(()=>-1);
await new Promise(r=>setTimeout(r,2000));
console.log('PRACTICE js requests: '+reqs.length+', first question at '+firstQ+'ms');
const bytes = await p1.evaluate(()=>performance.getEntriesByType('resource').filter(e=>/\.js/.test(e.name)).reduce((n,e)=>n+(e.transferSize||0),0));
console.log('PRACTICE js transfer KB: '+Math.round(bytes/1024));
await p1.close();
// 2. overflow at 320 on /events/
const p2=await b.newPage(); await p2.setViewport({width:320,height:800,isMobile:true,hasTouch:true});
await p2.goto(B+'/events/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:45000});
await new Promise(r=>setTimeout(r,2500));
const o=await p2.evaluate(()=>{
  const vw=window.innerWidth;
  const wide=[...document.querySelectorAll('body *')].map(e=>({t:e.tagName+'.'+(e.className||'').toString().split(' ')[0], r:e.getBoundingClientRect()})).filter(x=>x.r.right>vw+0.5).slice(0,12).map(x=>({el:x.t,right:Math.round(x.r.right),w:Math.round(x.r.width)}));
  const w=document.querySelector('main.wrap'), h=document.querySelector('.ui-head');
  return {vw, scrollW: document.scrollingElement.scrollWidth, wrap: w?Math.round(w.getBoundingClientRect().width):null, head: h?Math.round(h.getBoundingClientRect().width):null, wide};
});
console.log('EVENTS@320 '+JSON.stringify(o));
await b.close();
