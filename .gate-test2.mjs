import puppeteer from 'puppeteer-core';
const dir='/tmp/ng-fresh2-'+Date.now();
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:dir,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=(await b.pages())[0];
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
const out={};
const dlgs=async()=>pg.evaluate(()=>[...document.querySelectorAll('[role=dialog]')].filter(d=>d.offsetWidth||d.offsetHeight).map(d=>(d.innerText||'').replace(/\s+/g,' ').slice(0,90)));
const clickText=async(t)=>pg.evaluate(t=>{const els=[...document.querySelectorAll('button,a')];const e=els.find(x=>x.textContent.trim().toLowerCase().includes(t.toLowerCase()));if(e){e.click();return true}return false},t);
await pg.goto('https://apdullah111.github.io/nursegulf/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2500));
out.home_dialogs=await dlgs();
await clickText('Take a mock exam'); await new Promise(r=>setTimeout(r,1600));
out.mock_url=new URL(pg.url()).pathname; out.mock_dialogs=await dlgs();
const start=await pg.$('[data-gate]');
if(start){ await start.click(); await new Promise(r=>setTimeout(r,1800)); }
out.afterStart={url:new URL(pg.url()).pathname, dialogs:await dlgs(), body:await pg.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,160))};
await pg.screenshot({path:'/downloads/gate2-mock-390.png'});
for (const p of ['/practice/','/sim/','/cv/','/review/','/forms/','/pathways/']) {
  await pg.goto('https://apdullah111.github.io/nursegulf'+p+'?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,1400));
  out[p]={url:new URL(pg.url()).pathname, dialogs:await dlgs(), badge:await pg.evaluate(()=>!!document.querySelector('.ng-free'))};
}
await pg.goto('https://apdullah111.github.io/nursegulf/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1600));
await clickText('Sign in'); await new Promise(r=>setTimeout(r,1200));
out.signin={dialogs:await dlgs()};
console.log(JSON.stringify(out,null,1));
await b.close();
