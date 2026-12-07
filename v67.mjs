import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FILES={
  '/courses/index.json':'/tmp/fixture-courses.json',
  '/events/index.json':'/tmp/fixture-events.json',
};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){
    r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u]));
  }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4371);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots36/'; fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://localhost:4371/#/courses',{waitUntil:'networkidle0'}); await wait(1600);
console.log('390-CARDS',JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('.sch-card')].map(c=>({
  t:c.querySelector('h3')?.innerText.slice(0,24),
  h:Math.round(c.getBoundingClientRect().height),
  keyLines:Math.round((c.querySelector('.sch-key')?.getBoundingClientRect().height||0)/18),
  keyText:(c.querySelector('.sch-key')?.innerText||'').length,
  clamped:(()=>{const k=c.querySelector('.sch-key'); return k? k.scrollHeight>k.clientHeight+1 : null})()
})))));
console.log('docW',await pg.evaluate(()=>document.documentElement.scrollWidth));
await pg.screenshot({path:out+'courses-390.png',fullPage:false});
// detail of the long one shows the whole sentence
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sch-card')].find(x=>/معرفة/.test(x.innerText)); c.click();}); await wait(800);
console.log('DETAIL',JSON.stringify(await pg.evaluate(()=>({
  h1:document.querySelector('h1')?.innerText,
  cert:[...document.querySelectorAll('.sch-fact')].find(f=>/CERTIFICATE$/.test(f.querySelector('h4')?.innerText||''))?.innerText.replace(/\n/g,' ').length,
  full:document.body.innerText.includes('رقم تحقق')
}))));
await pg.screenshot({path:out+'course-detail-390.png'});
await b.close(); srv.close();
