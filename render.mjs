import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.glb':'model/gltf-binary','.png':'image/png'};
const PORT=5099;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0]||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(u.startsWith('/downloads/')) { if(send(u))return; }
  if(send(path.join('.',u)))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const [file,out,extra=''] = process.argv.slice(2);
const pg=await b.newPage(); const S=parseInt(process.env.SIZE||'700',10);
await pg.setViewport({width:S,height:S});
pg.on('console',m=>{const t=m.text(); if(t.includes('THREE')||t.includes('Error')) console.log('  [page]',t.slice(0,160));});
await pg.goto(`http://localhost:${PORT}/render.html?f=${encodeURIComponent(file)}${extra}`,{waitUntil:'load'});
await pg.waitForFunction('window.__done || window.__err',{timeout:60000});
const info=await pg.evaluate(()=>window.__done||{err:window.__err});
await pg.screenshot({path:out,omitBackground:true});
console.log(file,'->',out,JSON.stringify(info));
await b.close(); srv.close();
