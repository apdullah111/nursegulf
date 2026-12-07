import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4301);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const routes=[['home',''],['learn','#/learn'],['practice','#/practice'],['mock','#/mock'],['mistakes','#/mistakes'],['progress','#/progress'],['jobs','#/jobs'],['scholarships','#/scholarships']];
const vps=[{w:390,h:844,n:'390x844'},{w:390,h:560,n:'390x560'},{w:1280,h:800,n:'1280x800'}];
for(const vp of vps){
  const pg=await b.newPage(); pg.on('pageerror',e=>console.log('PAGEERROR:',e.message));
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:1,isMobile:vp.w<820,hasTouch:vp.w<820});
  for(const [name,hash] of routes){
    await pg.goto('http://localhost:4301/'+(hash||'#/'),{waitUntil:'networkidle0'});
    await wait(500);
    await pg.evaluate(()=>window.scrollTo(0,document.body.scrollHeight)); await wait(250);
    const m=await pg.evaluate(()=>{
      const tb=document.querySelector('.tabbar');
      const app=document.querySelector('.app');
      const main=document.querySelector('main.wrap');
      const tbr=tb?tb.getBoundingClientRect():null;
      const navTop=tbr&&tbr.height>0?tbr.top:window.innerHeight;
      const kids=[...main.children];
      const last=kids[kids.length-1];
      const lr=last?last.getBoundingClientRect():null;
      // any leaf text/element overlapping the nav band
      const hits=[];
      document.querySelectorAll('main.wrap *').forEach(el=>{
        const r=el.getBoundingClientRect();
        if(r.height===0||r.width===0) return;
        if(r.bottom>navTop+0.5 && r.top<window.innerHeight) {
          const txt=(el.textContent||'').trim().slice(0,40);
          if(el.children.length===0||/^(BUTTON|A)$/.test(el.tagName)) hits.push({tag:el.tagName,cls:el.className&&String(el.className).slice(0,30),txt,top:Math.round(r.top),bottom:Math.round(r.bottom)});
        }
      });
      return {
        padB:getComputedStyle(app).paddingBottom,
        navH:tbr?Math.round(tbr.height):0, navTop:Math.round(navTop),
        navBg:tb?getComputedStyle(tb).backgroundColor:'',
        docH:document.documentElement.scrollHeight, innerH:window.innerHeight,
        atBottom:Math.round(window.scrollY+window.innerHeight)>=document.documentElement.scrollHeight-1,
        lastTag:last?last.tagName+'.'+String(last.className).slice(0,24):null,
        lastBottom:lr?Math.round(lr.bottom):null,
        clearance:lr&&tbr?Math.round(navTop-lr.bottom):null,
        hits:hits.slice(0,6), hitCount:hits.length,
        docW:document.documentElement.scrollWidth,
      };
    });
    console.log(vp.n, name, JSON.stringify(m));
  }
  // scholarship detail bottom
  await pg.goto('http://localhost:4301/#/scholarships',{waitUntil:'networkidle0'}); await wait(500);
  await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(500);
  await pg.evaluate(()=>window.scrollTo(0,document.body.scrollHeight)); await wait(250);
  console.log(vp.n,'sch-detail',JSON.stringify(await pg.evaluate(()=>{
    const tb=document.querySelector('.tabbar'); const tbr=tb?tb.getBoundingClientRect():null;
    const navTop=tbr&&tbr.height>0?tbr.top:window.innerHeight;
    const sec=document.querySelector('.sch-detail');
    const last=[...(sec?sec.children:[])].pop(); const lr=last?last.getBoundingClientRect():null;
    return {lastTag:last?last.tagName+'.'+String(last.className).slice(0,24):null,lastBottom:lr?Math.round(lr.bottom):null,navTop:Math.round(navTop),clearance:lr?Math.round(navTop-lr.bottom):null,padB:getComputedStyle(document.querySelector('.app')).paddingBottom};
  })));
  await pg.close();
}
await b.close(); srv.close();
