import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const probe=async(withRecord)=>{
  const ctx=await b.createBrowserContext();
  const p=await ctx.newPage(); await p.setViewport({width:390,height:844});
  await p.goto(B+'/mock/?cb='+Math.random(),{waitUntil:'domcontentloaded',timeout:20000});
  if(withRecord) await p.evaluate(()=>localStorage.setItem('nursegulf-waiting',JSON.stringify({email:'probe@example.invalid',at:Date.now()})));
  await p.reload({waitUntil:'domcontentloaded',timeout:20000});
  await new Promise(r=>setTimeout(r,3500));
  await p.evaluate(()=>{const x=[...document.querySelectorAll('.grid-t .topic button')][0];x&&x.click()});
  await new Promise(r=>setTimeout(r,1200));
  const r=await p.evaluate(()=>{const o=document.getElementById('ng-overlay');return {open:o?!o.hidden:null,title:(document.getElementById('ng-title')||{}).textContent||null,keys:Object.keys(localStorage)}});
  await ctx.close(); return r;
};
console.log(JSON.stringify({fresh:await probe(false),waiting:await probe(true)},null,1));
await b.close();
