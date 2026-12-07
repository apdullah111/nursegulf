import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const serve=(root,port)=>http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join(root,u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join(root,u,'index.html')))return;}
  if(send(path.join(root,'404.html')))return; r.statusCode=404;r.end('')}).listen(port);
const B=serve('dist',4952);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const texts={};
for (const [tag,url] of [['live','https://apdullah111.github.io/nursegulf/'],['new','http://localhost:4952/nursegulf/']]) {
  const pg=await b.newPage(); await pg.setViewport({width:1280,height:900});
  const reqs=[];
  pg.on('request',r=>{const u=r.url(); if(/\.json|bank\//.test(u)) reqs.push(u.split('/').pop())});
  await pg.goto(url,{waitUntil:'load'}); await wait(8000);
  texts[tag]=await pg.evaluate(()=>(document.body.innerText||'').replace(/\s+/g,' ').trim());
  console.log(tag,'bank reqs',JSON.stringify([...new Set(reqs)].slice(0,8)), 'total res', await pg.evaluate(()=>performance.getEntriesByType('resource').length));
  await pg.close();
}
const a=texts.live, c=texts.new;
let i=0; while(i<Math.min(a.length,c.length)&&a[i]===c[i]) i++;
console.log('first diff at',i);
console.log('LIVE:',JSON.stringify(a.slice(Math.max(0,i-60),i+140)));
console.log('NEW :',JSON.stringify(c.slice(Math.max(0,i-60),i+140)));
console.log('lens',a.length,c.length);
await b.close(); B.close();
