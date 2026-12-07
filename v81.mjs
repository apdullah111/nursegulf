import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
await pg.goto('https://apdullah111.github.io/nursegulf/',{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,4000));
await pg.screenshot({path:'/tmp/L1.png'}); await new Promise(r=>setTimeout(r,2500)); await pg.screenshot({path:'/tmp/L2.png'});
console.log(JSON.stringify(await pg.evaluate(()=>({
  canvases:document.querySelectorAll('.scene3d canvas').length,
  chunk:[...document.querySelectorAll('script')].map(s=>s.src.split('/').pop()).filter(n=>/MedicalBackground|index-/.test(n)),
  reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,
  btn:document.querySelector('.motion-btn')?.getAttribute('aria-pressed')}))));
await b.close();
