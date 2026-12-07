import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png'};
const PORT=4921;
const roots={'/old':'/tmp/before','/new':'dist'};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0]; const pre=u.startsWith('/old')?'/old':'/new';
  let rel=u.slice(pre.length).replace(/^\/nursegulf/,'')||'/';
  const root=roots[pre];
  const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));return true}catch{return false}};
  if(send(path.join(root, rel==='/'?'index.html':rel)))return;
  if(rel.endsWith('/')&&send(path.join(root,rel,'index.html')))return;
  if(send(path.join(root,'404.html')))return; r.statusCode=404;r.end('')}).listen(PORT);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const probe=async(pg)=>pg.evaluate(()=>{
  const t=(s)=>{const e=document.querySelector(s); return e?e.textContent.replace(/\s+/g,' ').trim().slice(0,80):null};
  const r=(s)=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)];};
  const secs=[...document.querySelectorAll('.grid-t .topic, .sect, .card')].slice(0,6).map(e=>{const b=e.getBoundingClientRect(); return [Math.round(b.width),Math.round(b.height)];});
  return {
    h1:t('h1'), lead:t('.lead'), ctas:[...document.querySelectorAll('.hero-actions button')].map(x=>x.textContent.trim()),
    note:t('.note'), eyebrow:t('.eyebrow'),
    hero:r('.hero'), heroBox:r('.hero-copy'), canvas:r('canvas'), nav:r('.app-nav, header, .topbar'),
    scrollH:document.body.scrollHeight, cards:document.querySelectorAll('.grid-t .topic').length,
    counts:[...document.querySelectorAll('.note, .tag')].map(e=>e.textContent.trim()).slice(0,6),
    secSizes:secs,
  };
});
for (const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]) {
  const out={};
  for (const side of ['old','new']) {
    const pg=await b.newPage(); await pg.setViewport({width:w,height:h});
    await pg.goto(`http://localhost:${PORT}/${side}/nursegulf/`,{waitUntil:'load'});
    await pg.evaluate(()=>{localStorage.setItem('nursegulf.motion','off');});
    await pg.reload({waitUntil:'load'}); await wait(4000);
    out[side]=await probe(pg);
    await pg.screenshot({path:`/downloads/final3/prove-${side}-${tag}.png`});
    await pg.close();
  }
  const same=JSON.stringify(out.old)===JSON.stringify(out.new);
  console.log(tag, 'identical geometry+text:', same);
  if(!same){for(const k of Object.keys(out.old)){if(JSON.stringify(out.old[k])!==JSON.stringify(out.new[k])) console.log('  diff',k,'OLD',JSON.stringify(out.old[k]),'NEW',JSON.stringify(out.new[k]));}}
}
await b.close(); srv.close();
