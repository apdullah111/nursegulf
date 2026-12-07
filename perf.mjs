import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.glb':'model/gltf-binary','.png':'image/png'};
const PORT=5098;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(u.startsWith('/downloads/')) { if(send(u))return; }
  if(send(path.join('.',u)))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
for (const [file,extra] of process.argv.slice(2).map(a=>a.split('|'))) {
  const pg=await b.newPage(); await pg.setViewport({width:700,height:700});
  const cdp=await pg.createCDPSession();
  await cdp.send('Performance.enable');
  await pg.goto(`http://localhost:${PORT}/render.html?f=${encodeURIComponent(file)}&perf=1${extra?('&'+extra):''}`,{waitUntil:'load'});
  await pg.waitForFunction('window.__done || window.__err',{timeout:60000});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const perf=await pg.waitForFunction('window.__perf',{timeout:60000}).then(h=>h.jsonValue());
  const info=await pg.evaluate(()=>window.__done||{err:window.__err});
  console.log(path.basename(file), JSON.stringify(info), JSON.stringify(perf));
  await pg.close();
}
await b.close(); srv.close();
