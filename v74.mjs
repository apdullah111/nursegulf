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
}).listen(4378);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots40/';
fs.mkdirSync(out,{recursive:true});

async function run(w,h,tag,shots){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,deviceScaleFactor:w<500?2:1,isMobile:w<500,hasTouch:w<500});
  for (const [route,scroll,click,name] of shots){
    await pg.goto('http://localhost:4378/'+route,{waitUntil:'networkidle0'}); await wait(1500);
    if(click!==null&&click!==undefined){ await pg.evaluate(n=>{const all=[...document.querySelectorAll('.sch-card')];const c=typeof n==='number'?all[n]:all.find(x=>x.innerText.includes(n)); c&&c.click();},click); await wait(900); }
    await pg.evaluate(y=>window.scrollTo(0,y),scroll); await wait(450);
    const info=await pg.evaluate(()=>({y:Math.round(window.scrollY),
      top:getComputedStyle(document.querySelector('.top')).backgroundColor,
      tab:(document.querySelector('.tabbar')?getComputedStyle(document.querySelector('.tabbar')).backgroundColor:'n/a'),
      docW:document.documentElement.scrollWidth}));
    console.log(tag,name,JSON.stringify(info));
    await pg.screenshot({path:out+tag+'-'+name+'.png'});
  }
  await pg.close();
}

await run(390,844,'m',[
  ['#/events',320,null,'events-list'],
  ['#/events',900,null,'events-list-tabbar'],
  ['#/events',260,'ICN Congress','events-detail'],
  ['#/courses',320,null,'courses-list'],
  ['#/courses',260,0,'courses-detail'],
]);
await run(1280,900,'d',[
  ['#/events',320,null,'events-list'],
  ['#/events',260,'ICN Congress','events-detail'],
  ['#/courses',320,null,'courses-list'],
]);
await b.close(); srv.close();
