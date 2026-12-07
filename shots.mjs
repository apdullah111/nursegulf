import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{let p=path.join('dist',q.url==='/'?'index.html':q.url.split('?')[0]);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end()}}).listen(4173);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
fs.mkdirSync('/downloads/shots',{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const click=async(pg,txt)=>{const ok=await pg.evaluate(t=>{const els=[...document.querySelectorAll('button')].filter(x=>x.textContent.trim().startsWith(t)&&x.getBoundingClientRect().width>0);if(!els.length)return false;els[0].click();return true},txt);if(!ok)throw new Error('no button: '+txt);await wait(350)};
const sizes={m:{width:390,height:844,deviceScaleFactor:2,isMobile:true},d:{width:1280,height:800,deviceScaleFactor:1}};
for(const [k,v] of Object.entries(sizes)){
 const pg=await b.newPage();await pg.setViewport(v);
 await pg.goto('http://localhost:4173/',{waitUntil:'networkidle0'});
 await pg.addStyleTag({content:'.tabbar{position:static!important}.top{position:static!important}'});
 const snap=async n=>{await pg.screenshot({path:`/downloads/shots/${k}-${n}.png`,fullPage:true});};
 const info=await pg.evaluate(()=>({font:getComputedStyle(document.body).fontFamily,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}));
 console.log(k,JSON.stringify(info));
 await snap('1-home');
 await click(pg,'Topics');await snap('2-topics');
 await click(pg,'Practice');
 await pg.evaluate(()=>document.querySelectorAll('.opt')[2].click());await wait(200);
 await click(pg,'Check answer');await snap('3-practice');
 await click(pg,'Mock');await snap('4a-mock-intro');
 await click(pg,'Quick mock');
 for(let i=0;i<12;i++){ if(i<9) await pg.evaluate(j=>document.querySelectorAll('.opt')[j].click(),i%3); await click(pg,i<11?'Next':'Finish'); }
 await wait(300);await snap('4b-mock-run');
 await click(pg,'Submit');await wait(200);
 await pg.evaluate(()=>{const el=[...document.querySelectorAll('.mantine-Modal-body button')].find(x=>x.textContent.trim()==='Submit');if(el)el.click();});await wait(700);await snap('5-results');
 await pg.evaluate(()=>{document.querySelectorAll('.review').forEach(d=>d.open=true)});await wait(300);await snap('5b-review');
 await click(pg,'Progress');await snap('6-progress');
 const ov=await pg.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);console.log(k,'overflow',ov);
}
await b.close();srv.close();
