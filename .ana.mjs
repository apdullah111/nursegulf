import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const out={};
for(const w of [360,1280]){
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
  await p.setViewport({width:w,height:900});
  await p.goto('https://apdullah111.github.io/nursegulf/progress/?cb=a'+w+Math.random(),{waitUntil:'domcontentloaded',timeout:25000});
  await new Promise(r=>setTimeout(r,2500));
  out[w]=await p.evaluate(()=>{
    const cards=[...document.querySelectorAll('.ana-card')].map(c=>({cls:c.className.match(/ana-card--(\w+)/)?.[1],w:Math.round(c.getBoundingClientRect().width)}));
    const pill=document.querySelector('.ana-pill');
    return {cards, pillW:pill?Math.round(pill.getBoundingClientRect().width):null, pillWrap:pill?getComputedStyle(pill).whiteSpace:null, hscroll:document.documentElement.scrollWidth>window.innerWidth};
  });
  if(w===360) await p.screenshot({path:'/downloads/analytics-360.png',fullPage:false});
  await ctx.close();
}
console.log(JSON.stringify(out,null,0)); await b.close();
