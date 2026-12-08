import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const st=pg=>pg.evaluate(()=>({overlay:!!document.querySelector('.ng-overlay:not([hidden])'),url:location.pathname,foot:!!document.querySelector('footer')}));
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
// 1 sim plays signed out
await pg.goto(B+'/sim/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000}); await new Promise(r=>setTimeout(r,3500));
const before=await st(pg);
await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(e=>/cupboard|Open the cupboard/i.test(e.textContent));if(btn)btn.click();});
await new Promise(r=>setTimeout(r,1200));
const afterSim=await st(pg);
const tabs=await pg.evaluate(()=>[...document.querySelectorAll('[role=tab],.sim-tab,button')].filter(e=>e.offsetParent&&e.textContent.trim().length>2&&e.textContent.trim().length<24).length);
console.log('SIM signed out:', JSON.stringify({before,after:afterSim,tappable:tabs}));
// 2 footer links
await pg.goto(B+'/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000}); await new Promise(r=>setTimeout(r,2500));
const links=await pg.evaluate(()=>[...document.querySelectorAll('footer a, footer button')].map(e=>({t:e.textContent.trim().slice(0,18),href:e.getAttribute('href')})));
console.log('FOOTER controls:', JSON.stringify(links));
for (const label of ['Privacy','Credits']) {
  await pg.goto(B+'/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000}); await new Promise(r=>setTimeout(r,2000));
  const r=await pg.evaluate((lbl)=>{const el=[...document.querySelectorAll('footer a, footer button')].find(e=>new RegExp(lbl,'i').test(e.textContent));if(!el)return null;el.click();return el.textContent.trim();},label);
  await new Promise(r=>setTimeout(r,1800));
  console.log('FOOTER click',label,JSON.stringify(r),'->',JSON.stringify(await st(pg)));
}
// 3 gated page still gated: /mock Start
await pg.goto(B+'/mock/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000}); await new Promise(r=>setTimeout(r,3000));
const m0=await st(pg);
await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Start');if(btn)btn.click();});
await new Promise(r=>setTimeout(r,1500));
console.log('MOCK signed out: before',JSON.stringify(m0),'after Start',JSON.stringify(await st(pg)));
await b.close();
