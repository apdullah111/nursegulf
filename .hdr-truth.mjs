import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
for (const w of [390,768]) {
  const ctx=await b.createBrowserContext();
  const pg=await ctx.newPage();
  await pg.setViewport({width:w,height:844,isMobile:w<500,hasTouch:w<500,deviceScaleFactor:2});
  await pg.goto('https://apdullah111.github.io/nursegulf/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,1800));
  const dump=await pg.evaluate(()=>{
    const r=e=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.bottom)]};
    const vis=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0};
    const items=[...document.querySelectorAll('header button,header a,.nav-d button,.nav-d a,.bottomnav button,.bottomnav a,nav button,nav a')].filter(vis).map(e=>({tag:e.tagName,cls:e.className.toString().slice(0,30),txt:(e.textContent||'').trim().slice(0,22),rect:r(e)}));
    const bar=[...document.querySelectorAll('button,a')].filter(e=>{const b=e.getBoundingClientRect();return vis(e)&&b.top>window.innerHeight-120}).map(e=>({cls:e.className.toString().slice(0,26),txt:(e.textContent||'').trim().slice(0,24),rect:r(e)}));
    return {vh:window.innerHeight, items, bar};
  });
  console.log('== '+w, JSON.stringify(dump,null,0).slice(0,1500));
  await pg.screenshot({path:'/downloads/header-truth-'+w+'.png',fullPage:false});
  if(w===390){
    // open the More sheet from the bottom bar
    const more=await pg.$('.more-btn');
    if(more){ await more.click(); await new Promise(r=>setTimeout(r,1200));
      const sheet=await pg.evaluate(()=>{const s=document.querySelector('.more-sheet');return s?[...s.querySelectorAll('button,a')].map(e=>(e.textContent||'').trim().slice(0,28)).filter(Boolean):null});
      console.log('more sheet entries:', JSON.stringify(sheet));
      await pg.screenshot({path:'/downloads/header-390-more-sheet.png'});
    } else console.log('no .more-btn found at 390');
  }
  await ctx.close();
}
await b.close();
