import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4500);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final2/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
async function page(w,h,track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4500/#/',{waitUntil:'load'}); await wait(1200);
  await pg.evaluate(t=>{localStorage.clear(); localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));},track);
  await pg.reload({waitUntil:'load'}); await wait(2500);
  return pg;
}
// counts on both tracks + mock readiness
{
  let pg=await page(1280,900,'gulf');
  console.log('D GULF', await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent));
  await pg.screenshot({path:out+'counts-gulf-d.png'});
  await pg.goto('http://localhost:4500/?x=1#/mock',{waitUntil:'load'}); await wait(2000);
  console.log('D GULF MOCK', await pg.evaluate(()=>[...document.querySelectorAll('.sec .sub')].map(x=>x.textContent).find(t=>/bank holds/.test(t))||''));
  await pg.close();
  pg=await page(1280,900,'nclex');
  console.log('D NCLEX', await pg.evaluate(()=>document.querySelector('.hero .note')?.textContent));
  await pg.screenshot({path:out+'counts-nclex-d.png'});
  await pg.goto('http://localhost:4500/?x=2#/mock',{waitUntil:'load'}); await wait(2000);
  console.log('D NCLEX MOCK', await pg.evaluate(()=>[...document.querySelectorAll('.sec .sub')].map(x=>x.textContent).find(t=>/bank holds/.test(t))||''));
  await pg.close();
}
// sign-in entry at 1280 and 390 + dialog
{
  let pg=await page(1280,900,'gulf');
  await pg.evaluate(()=>{const l=document.querySelector('.signin-link'); l&&l.click();});
  await wait(1200);
  console.log('SIGNIN D', await pg.evaluate(()=>({open:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden), view:(document.querySelector('.ng-card')||{}).textContent?.replace(/\s+/g,' ').slice(0,50)})));
  await pg.screenshot({path:out+'signin-dialog-d.png'});
  await pg.close();
  pg=await page(390,844,'gulf');
  await pg.screenshot({path:out+'home-m.png'});
  await pg.evaluate(()=>{const b=document.querySelector('.more-btn'); b&&b.click();});
  await wait(900);
  await pg.screenshot({path:out+'more-sheet-m.png'});
  await pg.evaluate(()=>{const b=document.querySelector('.signin-sheet'); b&&b.click();});
  await wait(1300);
  console.log('SIGNIN M', await pg.evaluate(()=>({open:!!(document.querySelector('.ng-overlay')&&!document.querySelector('.ng-overlay').hidden)})));
  await pg.screenshot({path:out+'signin-dialog-m.png'});
  await pg.close();
}

console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
