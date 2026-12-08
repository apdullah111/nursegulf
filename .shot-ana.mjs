import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
for (const p of ['/progress/','/analytics/','/']) {
  await pg.goto('https://apdullah111.github.io/nursegulf'+p+'?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,1800));
  const m=await pg.evaluate(()=>({url:location.pathname,tracks:document.querySelectorAll('.ana-track').length,marks:document.querySelectorAll('.ana-mark').length,
    text:(document.body.innerText||'').slice(0,160).replace(/\n/g,' | ')}));
  console.log(JSON.stringify(m));
}
await b.close();
