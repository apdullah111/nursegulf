import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const ctx=await b.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1280,height:900});
await p.goto(B+'/?cb=intro'+Math.random(),{waitUntil:'domcontentloaded',timeout:20000});
const samples=[];
for(let i=0;i<16;i++){
  await new Promise(r=>setTimeout(r,500));
  samples.push(await p.evaluate(()=>{
    const el=document.querySelector('.ngi-stage')?.parentElement||document.querySelector('[class*=ngi]');
    const stage=document.querySelector('.ngi-stage');
    if(!stage) return {gone:true};
    const cs=getComputedStyle(stage), ce=el?getComputedStyle(el):null;
    const nav=[...document.querySelectorAll('.nav-d button')].find(b=>b.textContent.trim()==='Study');
    const r=nav?nav.getBoundingClientRect():null;
    const hit=r?document.elementFromPoint(Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)):null;
    return {stageOpacity:cs.opacity, stagePE:cs.pointerEvents, wrapPE:ce?ce.pointerEvents:null, hitIsNav: hit?nav.contains(hit)||hit===nav:null, hitTag:hit?hit.tagName:null};
  }));
}
console.log(JSON.stringify(samples.filter((s,i)=>i%2===0),null,0).replace(/\},\{/g,'},\n{'));
await b.close();
