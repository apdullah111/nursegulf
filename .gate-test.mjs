import puppeteer from 'puppeteer-core';
const dir='/tmp/ng-fresh-'+Date.now();
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:dir,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=(await b.pages())[0];
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
const out={};
const dlgs=async()=>pg.evaluate(()=>[...document.querySelectorAll('[role=dialog],.ng-root dialog,.ng-dialog')].map(d=>({vis:!!(d.offsetWidth||d.offsetHeight), text:(d.innerText||'').replace(/\s+/g,' ').slice(0,140)})));
const clickText=(t)=>pg.evaluate(t=>{const els=[...document.querySelectorAll('button,a')];const e=els.find(x=>x.textContent.trim().toLowerCase().includes(t.toLowerCase()));if(e){e.click();return e.textContent.trim().slice(0,50);}return null;},t);

await pg.goto('https://apdullah111.github.io/nursegulf/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2500));
out.storageKeys=await pg.evaluate(()=>Object.keys(localStorage));
out.mockBtn=await clickText('Take a mock exam');
await new Promise(r=>setTimeout(r,1800));
out.afterMockClick={url:new URL(pg.url()).pathname, dialogs:await dlgs()};

const gateSel=await pg.$('[data-gate]');
out.mockGateControls=await pg.evaluate(()=>[...document.querySelectorAll('[data-gate]')].map(e=>e.textContent.trim().slice(0,40)));
if(gateSel){ await gateSel.click(); await new Promise(r=>setTimeout(r,1500)); }
out.afterStartClick={url:new URL(pg.url()).pathname, dialogs:await dlgs()};
await pg.screenshot({path:'/downloads/gate-mock-390.png'});

await pg.goto('https://apdullah111.github.io/nursegulf/practice/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,2000));
out.practice={url:new URL(pg.url()).pathname, freeBadge:await pg.evaluate(()=>{const b=document.querySelector('.ng-free');return b?{text:b.textContent.trim(), aria:b.getAttribute('aria-label'), vis:!!(b.offsetWidth||b.offsetHeight)}:null;}),
  dialogs:await dlgs(), bodyHead:await pg.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,200))};
await pg.screenshot({path:'/downloads/gate-practice-390.png'});
console.log(JSON.stringify(out,null,1));
await b.close();
