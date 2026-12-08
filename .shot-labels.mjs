import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await pg.goto('https://apdullah111.github.io/nursegulf/forms/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1200));
const m=await pg.evaluate(()=>{
  const td=document.querySelector('.pw-table td[data-label]');
  const before=td?getComputedStyle(td,'::before').content:null;
  const row=document.querySelector('.pw-table tr:nth-child(2)');
  return {labels:document.querySelectorAll('[data-label]').length, firstLabel:td?td.getAttribute('data-label'):null,
    beforeContent:before, beforeFont:td?getComputedStyle(td,'::before').fontSize:null,
    scrollWidth:document.documentElement.scrollWidth, clientWidth:document.documentElement.clientWidth,
    h1font:getComputedStyle(document.querySelector('h1')).fontFamily.slice(0,30),
    bodyfont:getComputedStyle(document.body).fontFamily.slice(0,24),
    theadDisplay:getComputedStyle(document.querySelector('.pw-table thead')).display,
    css:[...document.styleSheets].map(s=>s.href).filter(Boolean).map(h=>h.split('/').pop())};
});
console.log('390:',JSON.stringify(m));
const t=await pg.$('.pw-table tr:nth-child(2)');
if(t) await t.screenshot({path:'/downloads/forms-390-labels-row.png'});
await pg.evaluate(()=>{const r=document.querySelector('.pw-table tr:nth-child(2)'); if(r) r.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,500));
await pg.screenshot({path:'/downloads/forms-390-labels.png'});
await pg.setViewport({width:1200,height:900,deviceScaleFactor:1});
await new Promise(r=>setTimeout(r,1200));
const m2=await pg.evaluate(()=>({labels:document.querySelectorAll('[data-label]').length,
  theadDisplay:getComputedStyle(document.querySelector('.pw-table thead')).display,
  beforeContent:getComputedStyle(document.querySelector('.pw-table td[data-label]'),'::before').content,
  sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth,
  h1font:getComputedStyle(document.querySelector('h1')).fontFamily.slice(0,30)}));
console.log('1200:',JSON.stringify(m2));
await pg.screenshot({path:'/downloads/forms-1200-labels.png'});
await b.close();
