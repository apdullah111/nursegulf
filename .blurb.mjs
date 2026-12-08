import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const out={};
for(const [track,label] of [['gulf','Saudi SNLE'],['nclex','NCLEX-RN']]){
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
  await p.setViewport({width:390,height:844});
  await p.goto(B+'/mock/?cb=b'+track,{waitUntil:'domcontentloaded',timeout:20000});
  await new Promise(r=>setTimeout(r,2500));
  await p.evaluate((l)=>{const x=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===l);x&&x.click()},label);
  await new Promise(r=>setTimeout(r,700));
  await p.goto(B+'/mock/?cb=b2'+track,{waitUntil:'domcontentloaded',timeout:20000});
  await new Promise(r=>setTimeout(r,2500));
  out[track]=await p.evaluate(()=>{const c=[...document.querySelectorAll('.grid-t .topic')].find(x=>/Case study set/.test(x.textContent));return c?{tag:c.querySelector('.tag').textContent,blurb:c.querySelector('p')?.textContent}:null});
  await ctx.close();
}
console.log(JSON.stringify(out,null,1)); await b.close();
