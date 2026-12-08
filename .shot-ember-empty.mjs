import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const ctx=await b.createBrowserContext();
const pg=await ctx.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await pg.evaluate(()=>{const c=document.querySelector('.ana-card--wide'); if(c) c.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,3000));
console.log(JSON.stringify(await pg.evaluate(()=>({marks:document.querySelectorAll('.ana-mark').length, areas:document.querySelectorAll('.ana-area').length,
  answers:Object.keys(JSON.parse(localStorage.getItem('ng.store.v2')||'{"answers":{}}').answers||{}).length, sw:document.documentElement.scrollWidth}))));
const card=await pg.$('.ana-card--wide'); if(card) await card.screenshot({path:'/downloads/ana-ember-empty-390.png'});
await b.close();
