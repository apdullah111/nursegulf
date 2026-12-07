import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4903;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join('dist',u==='/'?'index.html':u)))return;
  if(u.endsWith('/')){if(send(path.join('dist',u,'index.html')))return;}
  if(send(path.join('dist','404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const H=`http://localhost:${PORT}/nursegulf`;
const routes=['home','learn','practice/all','cases','mock','mistakes','progress','jobs','scholarships','courses','events','diplomas','pathways','pathway/egypt','pathway/snle','pathway/nclex','pathway/india'];
const errs=[];
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
  pg.on('pageerror',e=>errs.push(tag+':'+e.message));
  const bad=[];
  for (const r of routes) {
    await pg.goto(`${H}/${r==='home'?'':r}`,{waitUntil:'domcontentloaded'}); await wait(1100);
    const st=await pg.evaluate(()=>({path:location.pathname, text:(document.body.innerText||'').replace(/\s+/g,' ').trim().length, h1:(document.querySelector('h1')||{}).textContent?.slice(0,26)||null}));
    if (st.text < 200) bad.push([r, st]);
  }
  console.log(tag, 'routes ok', routes.length-bad.length, '/', routes.length, bad.length?JSON.stringify(bad):'');
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,4)));
await b.close(); srv.close();
