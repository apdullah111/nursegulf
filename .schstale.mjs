import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
await pg.goto(B+'/scholarships/?cb='+Date.now(),{waitUntil:'domcontentloaded',timeout:40000});
await new Promise(r=>setTimeout(r,4500));
const t=await pg.evaluate(()=>document.body.innerText.replace(/\s+/g,' '));
console.log('LIVE count line: '+(t.match(/\d+ verified[^.]{0,80}|\d+ not checked[^.]{0,80}/g)||['(none)']).join(' | '));
console.log('LIVE stale line visible: '+/Page not re-read since/.test(t));
await pg.screenshot({path:'/downloads/sch-live.png'});
const pg2=await b.newPage(); await pg2.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
await pg2.setRequestInterception(true);
pg2.on('request', async (req)=>{
  if (/scholarships\/index\.json/.test(req.url())) {
    try {
      const res = await fetch(req.url(), {cache:'no-store'});
      const j = await res.json();
      const list = j.entries || j.scholarships || j;
      if (Array.isArray(list) && list.length) { list[0].lastChecked = '2026-09-01'; list[0].checkNote = 'page moved'; }
      return req.respond({status:200, contentType:'application/json', body: JSON.stringify(j)});
    } catch (e) { return req.continue(); }
  }
  req.continue();
});
await pg2.goto(B+'/scholarships/?cb='+Date.now(),{waitUntil:'domcontentloaded',timeout:40000});
await new Promise(r=>setTimeout(r,5000));
const t2=await pg2.evaluate(()=>document.body.innerText.replace(/\s+/g,' '));
console.log('AGED stale line: '+(t2.match(/Page not re-read since[^.]{0,90}/)||['(none)'])[0]);
console.log('AGED count line: '+(t2.match(/\d+ verified[^.]{0,60}|\d+ not re-read[^.]{0,60}/g)||['(none)']).join(' | '));
await pg2.screenshot({path:'/downloads/sch-stale-aged.png'});
console.log('errors: '+(errs.join(' | ')||'none'));
await b.close();
