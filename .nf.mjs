import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const r=await pg.goto(B+'/no-such-page-xyz/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:40000});
await new Promise(x=>setTimeout(x,2500));
const info=await pg.evaluate(()=>({title:document.title,h1:(document.querySelector('h1')||{}).textContent,body:document.body.innerText.slice(0,260)}));
console.log('status',r.status()); console.log(JSON.stringify(info,null,1));
await pg.screenshot({path:'/downloads/notfound-390.png'}); await b.close();
