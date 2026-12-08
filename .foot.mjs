import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const out={};
for(const w of [360,1280]){
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
  await p.setViewport({width:w,height:900});
  await p.goto(B+'/practice/?cb=f'+w,{waitUntil:'domcontentloaded',timeout:20000});
  await new Promise(r=>setTimeout(r,2500));
  const el=await p.$('.foot');
  out[w]=await p.evaluate(()=>{
    const f=document.querySelector('.foot-founder');
    if(!f) return {found:false};
    const r=f.getBoundingClientRect(), cs=getComputedStyle(f);
    const foot=document.querySelector('.foot').getBoundingClientRect();
    return {found:true,text:f.textContent,rect:{w:Math.round(r.width),h:Math.round(r.height)},font:cs.fontSize,
      overflow:r.right>window.innerWidth, footW:Math.round(foot.width), docScroll:document.documentElement.scrollWidth, inner:window.innerWidth};
  });
  if(el) await el.screenshot({path:`/downloads/footer-${w}.png`});
  await ctx.close();
}
console.log(JSON.stringify(out,null,1)); await b.close();
