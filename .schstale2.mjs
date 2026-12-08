import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
await pg.setRequestInterception(true);
pg.on('request', async (req)=>{
  if (/scholarships\/index\.json/.test(req.url())) {
    try {
      const res = await fetch(req.url(), {cache:'no-store'});
      const j = await res.json();
      const list = j.entries || [];
      if (list.length) { list[0].last_checked = '2026-09-01'; list[0].check_status = list[0].check_status || 'page moved'; }
      return req.respond({status:200, contentType:'application/json', body: JSON.stringify(j)});
    } catch (e) { return req.continue(); }
  }
  req.continue();
});
await pg.goto(B+'/scholarships/?cb='+Date.now(),{waitUntil:'domcontentloaded',timeout:40000});
await new Promise(r=>setTimeout(r,5000));
// expand the first card
const opened = await pg.evaluate(()=>{ const el=[...document.querySelectorAll('article, li, .sch-card, .sch-item')].find(e=>e.offsetParent); if(el){ const btn=el.querySelector('button, summary, a'); if(btn){btn.click(); return true;} el.click(); return true;} return false; });
await new Promise(r=>setTimeout(r,1500));
const t=await pg.evaluate(()=>document.body.innerText.replace(/\s+/g,' '));
console.log('opened a card: '+opened);
console.log('stale line: '+(t.match(/Page not re-read since[^:]{0,40}(?::[^.]{0,40})?/)||['(none)'])[0]);
console.log('stale count in header: '+(t.match(/\d+ not re-read in 30 days/)||['(none)'])[0]);
console.log('checked line: '+(t.match(/Page checked [^:]{0,30}/)||['(none)'])[0]);
await pg.screenshot({path:'/downloads/sch-stale-aged.png'});
console.log('errors: '+(errs.join(' | ')||'none'));
await b.close();
