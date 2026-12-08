import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4975;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
await pg.evaluate(()=>document.querySelector('.sim-begin').click()); await wait(1500);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(x=>/Lines and access/i.test(x.textContent)); t.scrollIntoView({block:'center'}); t.click();});
await wait(600);
const tile=await pg.evaluate(()=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>/cannula/i.test(x.textContent)); e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};});
await pg.mouse.move(tile.x,tile.y); await pg.mouse.down(); await wait(600);
console.log(JSON.stringify(await pg.evaluate(()=>{
  const s=document.querySelector('.sim-sheet'); const r=s?s.getBoundingClientRect():null;
  const chain=[]; let e=s; while(e&&e!==document.documentElement){const cs=getComputedStyle(e); if(cs.transform!=='none'||cs.filter!=='none'||cs.willChange!=='auto'||cs.contain!=='none') chain.push({cls:(typeof e.className==='string'?e.className:'').slice(0,40), transform:cs.transform, filter:cs.filter, contain:cs.contain, willChange:cs.willChange}); e=e.parentElement;}
  return {sheet:r?{x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)}:null, pos:s?getComputedStyle(s).position:null, vh:innerHeight, scrollY:Math.round(scrollY), chain};
},null,1)));
await b.close(); srv.close();
