import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const out=[];const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);
for (const [track,shell,dlg] of [['nclex','.nc','.nc-overlay'],['gulf','.sn','.sn-ov']]) {
  const p=await b.newPage(); await p.setViewport({width:390,height:844});
  await p.evaluateOnNewDocument(t=>localStorage.setItem('ng.store.v2',JSON.stringify({track:t,answers:{},mocks:[],mistakes:{}})),track);
  await p.goto('http://localhost:4180/nursegulf/mock/',{waitUntil:'networkidle2'}); await sleep(1400);
  await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')][0];[...c.querySelectorAll('button')].find(x=>x.textContent.trim()==='Start')?.click();});
  await sleep(2400);
  ok(track+': shell is up', await p.evaluate(s=>!!document.querySelector(s),shell));
  // keyboard: tab to an option and press Enter
  const kb=await p.evaluate(()=>{const o=document.querySelector('.nc-opt, .sn-opt-box'); if(!o) return null; o.focus(); return document.activeElement===o;});
  if (kb!==null) { await p.keyboard.press('Enter'); await sleep(400);
    const chosen=await p.evaluate(()=>document.querySelectorAll('.nc-opt.on, .nc-opt[aria-checked="true"], .sn-opt-box.sel, .sn-opt-box[aria-pressed="true"]').length);
    ok(track+': an option can be chosen from the keyboard', chosen>0, 'chosen='+chosen); }
  await p.keyboard.press('Escape'); await sleep(700);
  ok(track+': Escape opens the way out', await p.evaluate(s=>!!document.querySelector(s),dlg));
  const txt=await p.evaluate(s=>(document.querySelector(s)?.innerText||'').replace(/\s+/g,' ').slice(0,80),dlg);
  out.push('NOTE '+track+': dialog reads "'+txt+'"');
  await p.close();
}
console.log(out.join('\n'));
await b.close();
