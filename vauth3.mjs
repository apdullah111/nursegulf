import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=5021;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// 1. signed out
let pg=await b.newPage(); await pg.setViewport({width:390,height:844});
let reqs=[]; pg.on('request',q=>{if(/auth\//.test(q.url())) reqs.push(q.url().split('/').pop())});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'}); await wait(6000);
console.log('signed-out auth requests:', JSON.stringify([...new Set(reqs)]));
await pg.evaluate(()=>{const bt=[...document.querySelectorAll('button')].find(x=>/^Sign in$/i.test((x.textContent||'').trim())); if(bt) bt.click();});
await wait(4000);
console.log('after click:', JSON.stringify(await pg.evaluate(()=>({auth:!!(window).NurseGulfAuth, dialog:!!document.querySelector('.ng-modal,.ng-auth-modal,[class*=ng-auth]')}))));
await pg.close();
// 2. signed in (a stored session key present)
pg=await b.newPage(); await pg.setViewport({width:390,height:844});
reqs=[]; pg.on('request',q=>{if(/auth\//.test(q.url())) reqs.push(q.url().split('/').pop())});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'domcontentloaded'});
await pg.evaluate(()=>{try{localStorage.setItem('nursegulf-auth','{"access_token":"x"}')}catch(e){}});
await pg.reload({waitUntil:'load'}); await wait(6000);
console.log('signed-in auth requests:', JSON.stringify([...new Set(reqs)]));
await b.close(); srv.close();
