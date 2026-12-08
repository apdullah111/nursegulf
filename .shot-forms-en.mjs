import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/forms/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1200));
const m=await pg.evaluate(()=>({arabic:(document.body.innerText.match(/[\u0600-\u06FF]/g)||[]).length,
  titles:[...document.querySelectorAll('.fg-t')].slice(0,6).map(t=>t.textContent.trim().slice(0,60)),
  sw:document.documentElement.scrollWidth}));
console.log(JSON.stringify(m));
await pg.evaluate(()=>{const r=document.querySelectorAll('.pw-table tr')[3]; if(r) r.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,500));
await pg.screenshot({path:'/downloads/forms-390-english.png'});
await b.close();
