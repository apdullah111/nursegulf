import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4493);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/signin/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,60));});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4493/#/',{waitUntil:'load'}); await wait(1200);
  await pg.evaluate(()=>localStorage.clear()); await pg.reload({waitUntil:'load'}); await wait(2600);
  const st=await pg.evaluate(()=>({dlg:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden),
    link:!!document.querySelector('.signin-link'), linkVisible:(()=>{const l=document.querySelector('.signin-link'); return l?getComputedStyle(l).display!=='none':false;})(),
    text:(document.querySelector('.signin-link')||{}).textContent||''}));
  console.log(tag,'HOME',JSON.stringify(st));
  await pg.screenshot({path:out+'home-'+tag+'.png'});
  if (tag==='d') {
    await pg.evaluate(()=>{const l=document.querySelector('.signin-link'); l&&l.click();});
    await wait(1200);
    const d=await pg.evaluate(()=>({open:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden), view:(document.querySelector('.ng-card')||{}).textContent?.replace(/\s+/g,' ').slice(0,90)||''}));
    console.log(tag,'DIALOG',JSON.stringify(d));
    await pg.screenshot({path:out+'dialog-d.png'});
  } else {
    await pg.evaluate(()=>{const b=document.querySelector('.more-btn'); b&&b.click();});
    await wait(900);
    const sheet=await pg.evaluate(()=>({open:!!document.querySelector('.more-sheet'), item:(document.querySelector('.signin-sheet')||{}).textContent?.replace(/\s+/g,' ').trim()||''}));
    console.log(tag,'SHEET',JSON.stringify(sheet));
    await pg.screenshot({path:out+'more-m.png'});
    await pg.evaluate(()=>{const b=document.querySelector('.signin-sheet'); b&&b.click();});
    await wait(1300);
    const d=await pg.evaluate(()=>({open:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden), sheetStill:!!document.querySelector('.more-sheet'), view:(document.querySelector('.ng-card')||{}).textContent?.replace(/\s+/g,' ').slice(0,90)||''}));
    console.log(tag,'DIALOG',JSON.stringify(d));
    await pg.screenshot({path:out+'dialog-m.png'});
  }
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,5)));
await b.close(); srv.close();
