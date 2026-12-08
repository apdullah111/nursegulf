import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/practice/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1500));
// pick the maternal-child section if there is a select
const sel=await pg.$('select');
if(sel){ await pg.select('select','maternal_child').catch(async()=>{await pg.select('select','Maternal-child nursing').catch(()=>{});}); }
await new Promise(r=>setTimeout(r,1500));
async function clickText(t){return pg.evaluate(t=>{const els=[...document.querySelectorAll('button,a,li')];const e=els.find(x=>x.textContent.trim().toLowerCase()===t.toLowerCase())||els.find(x=>x.textContent.trim().toLowerCase().includes(t.toLowerCase()));if(e){e.click();return e.tagName+':'+e.textContent.trim().slice(0,40);}return null;},t);}
for(let i=0;i<3;i++){
  await pg.evaluate(()=>{const li=[...document.querySelectorAll('li,button')].find(x=>/^1\./.test(x.textContent.trim())||x.textContent.trim().startsWith('Dry the baby'));if(li)li.click();});
  await new Promise(r=>setTimeout(r,500));
  console.log('submit ->', await clickText('Submit'));
  await new Promise(r=>setTimeout(r,1200));
  console.log('next ->', await clickText('Next'));
  await new Promise(r=>setTimeout(r,1200));
}
const st=await pg.evaluate(()=>localStorage.getItem('ng.store.v2'));
console.log(st.slice(0,600));
await b.close();
