import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4449);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/auth1/'; fs.mkdirSync(out,{recursive:true});
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const ctx=await b.createBrowserContext(); const pg=await ctx.newPage();
  const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  await pg.goto('http://localhost:4449/#/',{waitUntil:'load'}); await wait(2000);
  await pg.screenshot({path:out+'gate-'+tag+'-before.png'});
  await pg.evaluate(()=>{const el=[...document.querySelectorAll('button')].find(x=>/Start practising/i.test(x.textContent||'')); el&&el.click();});
  await wait(1600);
  const has=await pg.evaluate(()=>({overlay:!!document.querySelector('.ng-overlay'), card:!!document.querySelector('.ng-card'), h:document.querySelector('.ng-card')?.getBoundingClientRect().height}));
  console.log(tag,'DIALOG',JSON.stringify(has),'ERRORS',JSON.stringify(errs.slice(0,3)));
  await pg.screenshot({path:out+'gate-'+tag+'.png'});
  await pg.close(); await ctx.close();
}
await b.close(); srv.close();
