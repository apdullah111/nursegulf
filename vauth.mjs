import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4921;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errs=[];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(tag+':'+e.message));
  await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded'}); await wait(2500);
  const before=await pg.evaluate(()=>({auth:!!(window).NurseGulfAuth, loader:typeof (window).__ngLoadAuth}));
  // click Sign in before the idle loader has necessarily finished
  await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button,.signin-link')].find(x=>/^Sign in$/i.test((x.textContent||'').trim())); if(bt) bt.click();});
  await wait(3500);
  const after=await pg.evaluate(()=>({auth:!!(window).NurseGulfAuth, api:!!((window).NurseGulfAuth&&(window).NurseGulfAuth.open), dialog:!!document.querySelector('.ng-auth-modal,.ng-modal,[class*=auth]')}));
  await pg.screenshot({path:`/downloads/final3/auth-${tag}.png`});
  console.log(tag, JSON.stringify({before, after}));
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
