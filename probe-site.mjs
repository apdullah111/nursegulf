import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(5099);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:5099/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1200);

/* the test the parent asked for: the alarm row must be fully visible and fully tappable,
   which is a rectangle question, not a hit-test question */
const overlapAt=async(label)=>{
  const r=await pg.evaluate(()=>{
    const chipEls=[...document.querySelectorAll('.sim-alarm')].filter(e=>e.getBoundingClientRect().height>0);
    if(!chipEls.length) return {chips:0,overlaps:[]};
    const chips=chipEls.map(e=>({t:e.textContent.trim().slice(0,22),r:e.getBoundingClientRect()}));
    /* the row is itself sticky, so its own subtree is not an overlay on itself; the room's
       fixed background layers are behind everything and take no pointer, so they cannot cover
       a chip a student is trying to read or tap */
    const stickies=[...document.querySelectorAll('body *')].filter(e=>{
      const cs=getComputedStyle(e);
      return (cs.position==='fixed'||cs.position==='sticky') && e.getBoundingClientRect().height>0
        && cs.visibility!=='hidden' && cs.display!=='none' && cs.pointerEvents!=='none'
        && !e.closest('.sim-alarms') && !chipEls.some(c=>c.contains(e)||e.contains(c));
    });
    const out=[];
    for(const s of stickies){ const sr=s.getBoundingClientRect();
      for(const c of chips){ const ox=Math.min(sr.right,c.r.right)-Math.max(sr.left,c.r.left); const oy=Math.min(sr.bottom,c.r.bottom)-Math.max(sr.top,c.r.top);
        if(ox>0&&oy>0) out.push({el:(s.className||s.tagName).toString().slice(0,26), chip:c.t, px:Math.round(ox)+'x'+Math.round(oy), pos:getComputedStyle(s).position}); } }
    // and each chip's own centre must reach the chip itself, not something laid over it
    const swallowed=chipEls.filter(e=>{const r=e.getBoundingClientRect(); const at=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return !at || !(e.contains(at)||at.closest('.sim-alarm')===e)}).map(e=>e.textContent.trim().slice(0,22));
    return {chips:chips.length, overlaps:out, swallowed};
  });
  console.log('OVERLAP',label,JSON.stringify(r)); return r;
};
const H=await pg.evaluate(()=>document.documentElement.scrollHeight);
const mid=Math.round((H-800)/2), bot=H-800;
const res=[];
for(const [label,y] of [['top',0],['middle',mid],['bottom',bot]]){
  await pg.evaluate((y)=>window.scrollTo(0,y),y); await wait(450);
  res.push(await overlapAt(label));
  if(label!=='top') await pg.screenshot({path:'/tmp/ov-'+label+'.png'});
}

/* how a student actually reaches the siting control */
await pg.evaluate(()=>window.scrollTo(0,0)); await wait(400);
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
const tabs=await pg.evaluate(()=>{const r=document.querySelector('.sim-cats'); const bs=[...document.querySelectorAll('.sim-cats button')]; return {strip:{client:r.clientWidth, scroll:r.scrollWidth}, tabs:bs.map(b=>({t:b.textContent.trim().slice(0,30), left:Math.round(b.getBoundingClientRect().left), visible:b.getBoundingClientRect().left>=r.getBoundingClientRect().left && b.getBoundingClientRect().right<=r.getBoundingClientRect().right}))}});
console.log('CATS',JSON.stringify(tabs));
await pg.screenshot({path:'/tmp/site-cats.png'});
// the search route
await pg.evaluate(()=>{const i=document.querySelector('input[aria-label="Search the cupboard"]'); i.scrollIntoView({block:'center'}); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i,'cannula'); i.dispatchEvent(new Event('input',{bubbles:true}))}); await wait(700);
const found=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].map(x=>x.textContent.replace(/\s+/g,' ').trim().slice(0,70)); return {cells:c}});
console.log('SEARCH',JSON.stringify(found));
await pg.screenshot({path:'/tmp/site-search.png'});
// tap the item card, then its action verb
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Peripheral cannula/i.test(x.textContent)); c?.querySelector('.sim-item')?.click()}); await wait(700);
const dests=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Peripheral cannula/i.test(x.textContent)); const btns=[...(c?.querySelectorAll('.sim-dests button')||[])].map(b=>b.textContent.trim()); const verb=[...(c?.querySelectorAll('button')||[])].map(b=>b.textContent.trim()); const r=c?.getBoundingClientRect(); return {dests:btns, buttons:verb, inView:r? r.top>=0&&r.bottom<=800 : null, top:r?Math.round(r.top):null, bottom:r?Math.round(r.bottom):null}});
console.log('DESTS',JSON.stringify(dests));
await pg.screenshot({path:'/tmp/site-dests.png'});
// tap "Site in the back of the hand"
const t0=Date.now();
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Peripheral cannula/i.test(x.textContent)); const d=[...(c?.querySelectorAll('.sim-dests button')||[])].find(b=>/back of the hand/i.test(b.textContent)); d?.click()});
await wait(900);
const after=await pg.evaluate(()=>{const log=document.querySelector('.sim-log')?.innerText||''; const txt=document.body.innerText; return {log:log.split('\n').filter(l=>/access|cannula|Site/i.test(l)).slice(0,4), saysAccess:/Access is in/i.test(txt), saysSite:/Site the cannula/i.test(txt)}});
console.log('AFTER SITE',JSON.stringify(after),'ms',Date.now()-t0);
await pg.screenshot({path:'/tmp/site-after.png'});
await b.close(); srv.close();
console.log('OVERLAP SUMMARY', JSON.stringify(res.map((r,i)=>({at:['top','middle','bottom'][i], chips:r.chips, overlaps:r.overlaps.length, swallowed:(r.swallowed||[]).length, detail:r.overlaps.slice(0,3)}))));
process.exit(0);
