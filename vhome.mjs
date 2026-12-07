import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=5031;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// counts over time, JS on, throttled
let pg=await b.newPage(); await pg.setViewport({width:390,height:844,deviceScaleFactor:2});
await pg.emulateCPUThrottling(4);
const cdp=await pg.target().createCDPSession(); await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:1.6*1024*1024/8,uploadThroughput:750*1024/8});
await pg.evaluateOnNewDocument(()=>{window.__l=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__l.push({t:Math.round(e.startTime),el:(e.element&&e.element.tagName)||null});}).observe({type:'largest-contentful-paint',buffered:true});});
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'domcontentloaded'});
const seen=[];
for (let i=0;i<10;i++){ await wait(600); const t=await pg.evaluate(()=>{const m=(document.body.innerText||'').match(/([\d,]+)\s+practice items/i);return {n:m?m[1]:null,chars:(document.body.innerText||'').replace(/\s+/g,' ').trim().length}}); seen.push(t); }
const lcp=await pg.evaluate(()=>window.__l);
console.log('counts', JSON.stringify(seen.map(s=>s.n)), 'chars', JSON.stringify(seen.map(s=>s.chars)), 'lcp', JSON.stringify(lcp.slice(-2)));
await pg.close();
// JS off
pg=await b.newPage(); await pg.setViewport({width:390,height:844});
await pg.setJavaScriptEnabled(false);
await pg.goto('http://localhost:'+PORT+'/nursegulf/',{waitUntil:'load'}); await wait(1200);
await pg.screenshot({path:'/downloads/final3/home-nojs-m.png',fullPage:false});
const t=await pg.evaluate?0:0;
console.log('nojs shot written');
await b.close(); srv.close();
