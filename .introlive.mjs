import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
await p.setViewport({width:1280,height:900});
await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
await p.goto(B+'/?cb=il'+Math.random(),{waitUntil:'domcontentloaded',timeout:25000});
const t0=Date.now(); const samples=[];
for(let i=0;i<48;i++){
  await new Promise(r=>setTimeout(r,150));
  const s=await p.evaluate(()=>{
    const stage=document.querySelector('.ngi-stage');
    if(!stage) return {gone:true};
    const wrap=stage.parentElement;
    return {op:getComputedStyle(stage).opacity, stagePE:getComputedStyle(stage).pointerEvents, wrapPE:wrap?getComputedStyle(wrap).pointerEvents:null};
  });
  samples.push({ms:Date.now()-t0, ...s});
  if(s.gone) break;
}
const fade=samples.find(s=>s.op && parseFloat(s.op)<0.999 && parseFloat(s.op)>0);
const zero=samples.find(s=>s.op && parseFloat(s.op)===0);
console.log(JSON.stringify({firstFade:fade, atZero:zero, tail:samples.slice(-4), n:samples.length},null,0));
await b.close();
