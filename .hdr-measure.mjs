import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
for (const w of [390,768]) {
  const ctx=await b.createBrowserContext();
  const pg=await ctx.newPage();
  await pg.setViewport({width:w,height:844,isMobile:w<500,hasTouch:w<500,deviceScaleFactor:2});
  await pg.goto('https://apdullah111.github.io/nursegulf/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,1800));
  const m=await pg.evaluate(()=>{
    const r=e=>{const b=e.getBoundingClientRect();return {w:Math.round(b.width),h:Math.round(b.height),right:Math.round(b.right),left:Math.round(b.left)}};
    const si=document.querySelector('.signin-link'); const more=document.querySelector('.more-btn');
    const hdr=document.querySelector('header,.hdr,.nav-d')||document.body;
    const cont=hdr.querySelector('.wrap,.container')||hdr;
    return {signin:si?r(si):null, more:more?r(more):null, container:r(cont),
      signinInside: si&&cont? (si.getBoundingClientRect().right <= cont.getBoundingClientRect().right+1) : null,
      docOverflow: document.documentElement.scrollWidth-document.documentElement.clientWidth};
  });
  console.log(w, JSON.stringify(m));
  if(w===390){ await pg.screenshot({path:'/downloads/header-390-44.png',clip:{x:0,y:0,width:390,height:120}}); }
  await ctx.close();
}
await b.close();
