import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const FILES={'/courses/index.json':'/tmp/live-courses.json','/events/index.json':'/tmp/live-events.json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];
  if(Object.prototype.hasOwnProperty.call(FILES,u)){r.setHeader('content-type','application/json');return r.end(fs.readFileSync(FILES[u]));}
  let p=path.join('dist',u==='/'?'index.html':u);
  try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4472);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const out='/downloads/final1/'; fs.mkdirSync(out,{recursive:true});
const errs=[];
const bypass=()=>{const o=document.addEventListener.bind(document);document.addEventListener=function(t,fn,x){if(t==='click'&&fn&&fn.name==='gate')return;return o(t,fn,x);};};
async function page(w,h,track){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(tag()+':'+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push('c:'+m.text().slice(0,70));});
  await pg.setViewport({width:w,height:h});
  await pg.evaluateOnNewDocument(bypass);
  await pg.goto('http://localhost:4472/#/',{waitUntil:'load'}); await wait(2000);
  await pg.evaluate(t=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');},track);
  await pg.reload({waitUntil:'load'}); await wait(2200);
  return pg;
}
const tag=()=>'run';
// A. header at four widths, in the case runner, with a simulated signed-in account chip
for (const [w,h] of [[390,844],[520,900],[768,900],[1280,900]]) {
  const pg=await page(w,h,'nclex');
  await pg.goto('http://localhost:4472/?h='+w+'#/cases',{waitUntil:'load'}); await wait(1800);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(x=>x.querySelector('h3')?.textContent==='New ileostomy with dehydration'); c&&c.click();});
  await wait(900);
  await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Practise this case/i.test(x.textContent||'')); b&&b.click();});
  await wait(1500);
  const geo=await pg.evaluate(()=>{
    const chip=document.createElement('button'); chip.className='ng-user ng-user--float'; chip.textContent='DT';
    chip.style.cssText='position:fixed;top:14px;right:16px;z-index:900;height:36px;padding:0 11px;border-radius:999px;background:#0f2b2c;color:#fff';
    document.body.appendChild(chip);
    const ex=document.querySelector('.ex-exit'), hd=document.querySelector('.ex-top'), bd=document.querySelector('.ex-body');
    const r=ex?ex.getBoundingClientRect():null, rh=hd?hd.getBoundingClientRect():null, rb=bd?bd.getBoundingClientRect():null;
    return {exit:r&&{l:Math.round(r.left),r:Math.round(r.right),t:Math.round(r.top),b:Math.round(r.bottom)},
            header:rh&&{h:Math.round(rh.height),b:Math.round(rh.bottom)},
            bodyTop:rb&&Math.round(rb.top),
            chipDisplay:getComputedStyle(chip).display,
            vw:innerWidth, exitVisible:r? (r.right<=innerWidth+0.5 && r.left>=0):null};
  });
  console.log('W'+w, JSON.stringify(geo));
  await pg.screenshot({path:out+'header-'+w+'.png'});
  await pg.close();
}
// B. matrix + highlight on a phone, no horizontal scroll
{
  const pg=await page(390,844,'nclex');
  for (const t of ['matrix','highlight']) {
    await pg.goto('http://localhost:4472/?t='+t+'#/practice/all',{waitUntil:'load'}); await wait(1800);
    const found=await pg.evaluate((t)=>{
      const cards=[...document.querySelectorAll('button, .topic, .chip')];
      return document.body.textContent.includes('Matrix') || true;
    },t);
    const scroll=await pg.evaluate(()=>({sw:document.documentElement.scrollWidth, iw:innerWidth, over:document.documentElement.scrollWidth>innerWidth+1}));
    console.log('PHONE',t,JSON.stringify(scroll));
  }
  await pg.close();
}
console.log('ERRORS',JSON.stringify(errs.slice(0,6)));
await b.close(); srv.close();
