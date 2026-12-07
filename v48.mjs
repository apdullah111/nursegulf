import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4305);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for(const [w,h] of [[360,640],[320,568]]){
  const pg=await b.newPage();
  await pg.setViewport({width:w,height:h,isMobile:true,hasTouch:true});
  await pg.goto('http://localhost:4305/#/',{waitUntil:'networkidle0'}); await wait(600);
  const m=await pg.evaluate(()=>{
    const tb=document.querySelector('.tabbar');
    return {docW:document.documentElement.scrollWidth, navH:Math.round(tb.getBoundingClientRect().height),
      navVar:getComputedStyle(document.documentElement).getPropertyValue('--nav-h').trim(),
      pad:getComputedStyle(document.querySelector('.app')).paddingBottom,
      btns:[...tb.querySelectorAll('button')].map(b=>{const l=b.querySelector('.lbl');const r=b.getBoundingClientRect();return {t:l.innerText,w:Math.round(r.width),h:Math.round(r.height),over:l.scrollWidth-l.clientWidth};})};
  });
  console.log(w+'x'+h,JSON.stringify(m));
  await pg.evaluate(()=>document.querySelector('.more-btn').click()); await wait(400);
  console.log(w+'x'+h,'sheet',JSON.stringify(await pg.evaluate(()=>{const s=document.querySelector('.more-sheet');const r=s.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),vh:window.innerHeight,scrollable:s.scrollHeight>s.clientHeight,h:Math.round(r.height)};})));
  await pg.screenshot({path:`/downloads/shots23/bar-${w}.png`,clip:{x:0,y:h-70,width:w,height:70}});
  await pg.close();
}
await b.close(); srv.close();
