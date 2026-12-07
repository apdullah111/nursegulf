// Landing-page performance, measured on a simulated mid-range phone on slow 4G.
// Not Lighthouse: same shape of numbers (LCP, TBT, bytes, requests) from CDP throttling.
import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg'};
const PORT=Number(process.argv[2]||4911);
const ROUTE=process.argv[3]||'';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.setUserAgent('Mozilla/5.0 (Linux; Android 12; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36');
const cdp=await pg.target().createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:1.6*1024*1024/8,uploadThroughput:750*1024/8});
await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
let bytes=0, reqs=0; const byType={};
pg.on('request',r=>{reqs++;});
pg.on('response',async (r)=>{try{const h=r.headers()['content-length']; const len=h?Number(h):(await r.buffer()).length; bytes+=len; const t=(r.request().resourceType()); byType[t]=(byType[t]||0)+len;}catch{}});
await pg.evaluateOnNewDocument(()=>{
  window.__lcp=0; window.__tbt=0; window.__firstText=0;
  new PerformanceObserver(l=>{for(const e of l.getEntries()) window.__lcp=Math.max(window.__lcp, e.startTime);}).observe({type:'largest-contentful-paint',buffered:true});
  new PerformanceObserver(l=>{for(const e of l.getEntries()) if(e.duration>50) window.__tbt+=e.duration-50;}).observe({type:'longtask',buffered:true});
  new PerformanceObserver(l=>{for(const e of l.getEntries()){ if(!window.__firstText){ const n=e.target; if(n&&n.textContent&&n.textContent.trim().length>20) window.__firstText=e.startTime; } }}).observe({type:'element',buffered:true});
});
const t0=Date.now();
await pg.goto(`http://localhost:${PORT}/nursegulf/${ROUTE}`,{waitUntil:'load',timeout:60000});
// wait until real text is painted, up to 20s
await pg.waitForFunction(()=>{const m=document.querySelector('main'); return m && m.innerText.replace(/\s+/g,' ').trim().length>80;},{timeout:20000}).catch(()=>{});
const textAt=Date.now()-t0;
await new Promise(r=>setTimeout(r,3000));
const m=await pg.evaluate(()=>({lcp:Math.round(window.__lcp), tbt:Math.round(window.__tbt), text:document.querySelector('main')?.innerText.replace(/\s+/g,' ').trim().slice(0,60), h1:document.querySelector('h1')?.textContent?.slice(0,40), dom:document.querySelectorAll('*').length}));
console.log(JSON.stringify({route:ROUTE||'/home', lcp_ms:m.lcp, tbt_ms:m.tbt, firstText_ms:textAt, requests:reqs, transferred_kb:Math.round(bytes/1024), byType:Object.fromEntries(Object.entries(byType).map(([k,v])=>[k,Math.round(v/1024)])), h1:m.h1, domNodes:m.dom}));
await b.close(); srv.close();
