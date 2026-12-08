import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary'};
const PORT=5007; const ROOT='/downloads/block/dist';
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};if(send(path.join(ROOT,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(ROOT,u,'index.html')))return;if(send(path.join(ROOT,'index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for(const w of [360,1280]){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:800,deviceScaleFactor:2,isMobile:w<500,hasTouch:w<500});
  const cdp=await pg.target().createCDPSession();
  await cdp.send('Page.enable'); await cdp.send('Debugger.enable');
  await pg.goto(`http://localhost:${PORT}/nursegulf/`,{waitUntil:'domcontentloaded',timeout:60000});
  await wait(800);
  await cdp.send('Debugger.pause');
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
  await cdp.send('Debugger.resume');
  fs.writeFileSync(`/downloads/intro-frozen-${w}.png`,Buffer.from(shot.data,'base64'));
  console.log(w,'bytes',Buffer.from(shot.data,'base64').length);
  await pg.close();
}
await b.close(); srv.close();
