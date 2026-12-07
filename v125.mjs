import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist-variant',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4462);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  await pg.goto('http://localhost:4462/#/',{waitUntil:'load'}); await wait(2300);
  await pg.evaluate(()=>localStorage.clear()); await pg.reload({waitUntil:'load'}); await wait(2300);
  const navs=await pg.evaluate(()=>[...document.querySelectorAll('.nav-d button, .tabbar button')].map(x=>({t:x.textContent.trim(),gate:x.hasAttribute('data-gate')})));
  console.log(tag,'NAV_GATES',JSON.stringify(navs.filter(n=>/Practice|Mock|Study|Jobs|Progress|Home/i.test(n.t))));
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.nav-d button, .tabbar button')].find(x=>/^Jobs$/i.test(x.textContent.trim())); b&&b.click();});
  await wait(1400);
  console.log(tag,'JOBS_FREE hash', await pg.evaluate(()=>location.hash), 'overlay', await pg.evaluate(()=>!!document.querySelector('.ng-overlay:not([hidden])')));
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('.nav-d button, .tabbar button')].find(x=>/^Practice$/i.test(x.textContent.trim())); b&&b.click();});
  await wait(1200);
  console.log(tag,'PRACTICE_GATED hash', await pg.evaluate(()=>location.hash), 'overlay', await pg.evaluate(()=>!!document.querySelector('.ng-overlay:not([hidden])')));
  await pg.screenshot({path:'/downloads/gate-variant/variant-'+tag+'-jobs.png'});
  await pg.close();
}
await b.close(); srv.close();
