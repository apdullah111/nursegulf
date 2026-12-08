import puppeteer from 'puppeteer-core';
const BASE='https://apdullah111.github.io/nursegulf/';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const [name,p] of [['home',''],['jobs','jobs/'],['practice','practice/']]) {
  const pg=await b.newPage();
  await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const cdp=await pg.target().createCDPSession();
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:51200,uploadThroughput:51200});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const reqs=[];
  pg.on('response',(r)=>{const h=r.headers();reqs.push({u:r.url().replace(BASE,'').split('?')[0],b:Number(h['content-length']||0),ct:(h['content-type']||'').split(';')[0]});});
  const t0=Date.now();
  await pg.goto(BASE+p,{waitUntil:'load',timeout:180000});
  const loadMs=Date.now()-t0;
  let fcp=null; try{ fcp=await pg.evaluate(()=>{const e=performance.getEntriesByName('first-contentful-paint')[0];return e?Math.round(e.startTime):null});}catch{}
  await new Promise(r=>setTimeout(r,2000));
  const total=reqs.reduce((a,x)=>a+x.b,0);
  console.log(JSON.stringify({name,loadMs,fcp,requests:reqs.length,totalKB:Math.round(total/1024),
    top:reqs.map(x=>({u:x.u,kb:Math.round(x.b/1024),ct:x.ct})).sort((a,c)=>c.kb-a.kb).slice(0,10)}));
  await pg.close();
}
await b.close();
