import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4997);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
for(const f of fs.readdirSync('dist/assets').filter(f=>f.startsWith('index-')&&f.endsWith('.js'))){const b=fs.readFileSync('dist/assets/'+f);console.log('ASSET',f,b.length,'sha256',crypto.createHash('sha256').update(b).digest('hex').slice(0,12))}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
for (const vp of [{width:360,height:800,tag:'800'},{width:360,height:640,tag:'640'}]) {
  const pg=await b.newPage(); await pg.setViewport({width:vp.width,height:vp.height,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await pg.goto('http://127.0.0.1:4997/nursegulf/sim/',{waitUntil:'load'});
  await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(800);
  await (await pg.$('.sim-cabtab')).tap(); await wait(700);
  await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/vasopressor/i.test(b.textContent)); if(t)t.click()}); await wait(500);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); c?.querySelector('.sim-give')?.click()}); await wait(500);
  await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/Noradrenaline/i.test(x.textContent)); const d=[...c.querySelectorAll('.sim-dest')].find(x=>/Channel A/i.test(x.textContent)); d?.click()}); await wait(3200);
  const m=await pg.evaluate(()=>{
    const bl=document.querySelector('.sim-blocker'); const leave=[...document.querySelectorAll('button')].find(b=>/Leave the bay/i.test(b.textContent));
    const eyebrow=document.querySelector('.sim-eyebrow'); const mon=document.querySelector('.nm')||document.querySelector('[class*=monitor]');
    const r=(e)=>e?e.getBoundingClientRect():null; const blr=r(bl), lr=r(leave), er=r(eyebrow), mr=r(mon);
    const cx=lr?lr.x+lr.width/2:0, cy=lr?lr.y+lr.height/2:0; const hit=document.elementFromPoint(cx,cy);
    const overlap=(a,b)=>!!a&&!!b&&!(a.bottom<=b.top||b.bottom<=a.top||a.right<=b.left||b.right<=a.left);
    return {blockerText:bl?.innerText.replace(/\s+/g,' ').slice(0,60), blockerRect:blr&&{t:Math.round(blr.top),b:Math.round(blr.bottom),h:Math.round(blr.height)},
      leaveVisible:!!leave, leaveHit:hit?hit.tagName+'.'+(hit.className||'').toString().slice(0,24):'none', leaveHitIsLeave:/Leave the bay/i.test(hit?.textContent||''),
      eyebrowVisible:!!eyebrow&&er.height>0, blockerOverLeave:overlap(blr,lr), blockerOverMonitor:overlap(blr,mr), monitorTop:mr&&Math.round(mr.top), vh:innerHeight}});
  console.log('VP', vp.tag, JSON.stringify(m));
  await pg.screenshot({path:'/tmp/banner-'+vp.tag+'.png'});
  await pg.close();
}
await b.close(); srv.close(); process.exit(0);
