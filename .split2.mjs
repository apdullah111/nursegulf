import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary','.mp3':'audio/mpeg','.webm':'video/webm','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
const GZ=new Set(['.html','.js','.css','.json','.svg']);
const PORT=4973;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{let buf=fs.readFileSync(f);const ext=path.extname(f);r.setHeader('content-type',types[ext]||'application/octet-stream');if(GZ.has(ext)&&/gzip/.test(q.headers['accept-encoding']||'')){buf=zlib.gzipSync(buf);r.setHeader('content-encoding','gzip');}r.setHeader('content-length',buf.length);r.end(buf);return true}catch{return false}};if(send(path.join('/downloads/block/dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('/downloads/block/dist',u,'index.html')))return;if(send(path.join('/downloads/block/dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const [name,p] of [['sim','sim/'],['home','']]) {
  const pg=await b.newPage();
  await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const cdp=await pg.target().createCDPSession();
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:51200,uploadThroughput:51200});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const reqs=[];
  pg.on('response',(r)=>{const h=r.headers();reqs.push({u:r.url().replace(`http://localhost:${PORT}`,''),b:Number(h['content-length']||0),ct:(h['content-type']||'').split(';')[0]});});
  const t0=Date.now();
  await pg.goto(`http://localhost:${PORT}/nursegulf/${p}`,{waitUntil:'load',timeout:180000});
  const loadMs=Date.now()-t0;
  let fcp=null,interactive=null;
  try{ fcp=await pg.evaluate(()=>{const e=performance.getEntriesByName('first-contentful-paint')[0];return e?Math.round(e.startTime):null});}catch{}
  try{ interactive=await pg.waitForSelector('.sim-begin',{timeout:60000}).then(()=>Date.now()-t0).catch(()=>null);}catch{}
  await new Promise(r=>setTimeout(r,2500));
  const total=reqs.reduce((a,x)=>a+x.b,0);
  console.log(JSON.stringify({name,loadMs,fcp,beginMs:interactive,requests:reqs.length,totalKB:Math.round(total/1024),
    top:reqs.map(x=>({u:x.u.split('?')[0],kb:Math.round(x.b/1024),ct:x.ct})).sort((a,c)=>c.kb-a.kb).slice(0,14)}));
  await pg.close();
}
await b.close(); srv.close();
