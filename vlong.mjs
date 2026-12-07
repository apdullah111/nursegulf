import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=5001;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
for (const [tag,url] of [['live','https://apdullah111.github.io/nursegulf/'],['new','http://localhost:'+PORT+'/nursegulf/']]) {
  const pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
  await pg.emulateCPUThrottling(4);
  await pg.evaluateOnNewDocument(()=>{window.__lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push(Math.round(e.duration));}).observe({type:'longtask',buffered:true});});
  await pg.goto(url,{waitUntil:'load'});
  await new Promise(r=>setTimeout(r,12000));
  const o=await pg.evaluate(()=>({n:window.__lt.length,sum:window.__lt.reduce((a,c)=>a+c,0),max:Math.max(0,...window.__lt)}));
  console.log(tag, JSON.stringify(o));
  await pg.close();
}
await b.close(); srv.close();
