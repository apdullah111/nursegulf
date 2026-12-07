import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{
  let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){ r.setHeader('content-type','application/json'); return r.end(fs.readFileSync(FILES[u])); }
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}
  catch{r.statusCode=404;r.end('')}
}).listen(4380);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/shots45/'; fs.mkdirSync(out,{recursive:true});

async function shot(w,h,tag,route='#/'){
  const pg=await b.newPage();
  const errs=[]; pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200))}); pg.on('pageerror',e=>errs.push('pageerror: '+e.message));
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  const t0=Date.now();
  await pg.goto('http://localhost:4380/'+route,{waitUntil:'load'});
  await wait(4200);
  const info=await pg.evaluate(()=>{
    const c=document.querySelector('.scene3d');
    const res=performance.getEntriesByType('resource').filter(r=>/MedicalBackground/.test(r.name)).map(r=>({name:r.name.split('/').pop(),kb:Math.round((r.transferSize||0)/1024),ms:Math.round(r.duration)}));
    return {canvas:!!c, w:c?c.width:0, h:c?c.height:0, cssw:c?c.clientWidth:0, docW:document.documentElement.scrollWidth,
      dots:!!document.querySelector('.particles'), chunk:res, dpr:devicePixelRatio};
  });
  console.log(tag, JSON.stringify(info), 'firstPaintMs', Date.now()-t0, 'errors', JSON.stringify(errs.slice(0,4)));
  await pg.screenshot({path:out+tag+'.png'});
  return pg;
}
const routes=[['home','#/'],['courses','#/courses'],['events','#/events'],['scholarships','#/scholarships']];
for(const [name,r] of routes){ const pg=await shot(390,844,'m-'+name,r); await pg.close(); }
for(const [name,r] of routes){ const pg=await shot(1280,900,'d-'+name,r); await pg.close(); }
await b.close(); srv.close();
