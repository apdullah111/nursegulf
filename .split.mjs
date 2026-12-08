import puppeteer from 'puppeteer-core';
const BASE='https://apdullah111.github.io/nursegulf/';
const routes=[['home',''],['jobs','jobs/'],['practice','practice/']];
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const [name,path] of routes) {
  const pg=await b.newPage();
  await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const cdp=await pg.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:Math.round(400*1024/8),uploadThroughput:Math.round(400*1024/8)});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const reqs=[];
  pg.on('response',async(r)=>{
    try{ const h=r.headers(); const len=Number(h['content-length']||0); reqs.push({u:r.url().replace(BASE,''),s:r.status(),b:len,ct:h['content-type']||''}); }catch{}
  });
  const t0=Date.now();
  await pg.goto(BASE+path+'?_cb='+t0,{waitUntil:'load',timeout:120000});
  const loadMs=Date.now()-t0;
  let fcp=null;
  try{ fcp=await pg.evaluate(()=>{const e=performance.getEntriesByName('first-contentful-paint')[0]; return e?Math.round(e.startTime):null;}); }catch{}
  await new Promise(r=>setTimeout(r,3000));
  const total=reqs.reduce((a,x)=>a+x.b,0);
  const js=reqs.filter(x=>/javascript|css/.test(x.ct)||/\.(js|css)/.test(x.u));
  console.log(JSON.stringify({name,loadMs,fcp,requests:reqs.length,totalKB:Math.round(total/1024),
    assets:js.map(x=>({u:x.u.split('?')[0],kb:Math.round(x.b/1024),ct:x.ct.split(';')[0]})).sort((a,c)=>c.kb-a.kb),
    nonAssetKB:Math.round((total-js.reduce((a,x)=>a+x.b,0))/1024)}));
  await pg.close();
}
await b.close();
