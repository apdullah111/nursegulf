import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await pg.evaluate(()=>{const c=document.querySelector('.ana-card--wide'); c.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,3000));
await pg.evaluate(()=>{
  const li=[...document.querySelectorAll('.ana-area')].find(x=>/Maternal/.test(x.textContent));
  const fill=li.querySelector('.ana-fill'); fill.style.transition='none'; fill.style.transform='scaleX(0.42)';
  const card=document.querySelector('.ana-card--wide'); card.style.opacity='1'; card.style.transform='none';
  document.querySelectorAll('.ana-sweep').forEach(s=>s.remove());
});
await new Promise(r=>setTimeout(r,600));
const card=await pg.$('.ana-card--wide');
await card.screenshot({path:'/downloads/ana-mark-now-390.png'});
const li=await pg.$('.ana-area:nth-child(2)');
await li.screenshot({path:'/downloads/ana-mark-row-390.png'});
await b.close();
