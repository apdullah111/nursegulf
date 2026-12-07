import puppeteer from 'puppeteer-core';
const B='http://localhost:4180';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const out=[]; const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);

async function run(w,h){
  const p=await b.newPage(); await p.setViewport({width:w,height:h});
  await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
  await p.goto(B+'/nursegulf/mock/',{waitUntil:'networkidle2'}); await sleep(1200);
  const start=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Start');if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
  await p.mouse.click(start.x,start.y);
  await p.waitForSelector('.sn-hd',{timeout:10000}); await sleep(700);
  // real mouse click, verifying what is actually under the point before clicking
  const clickExact=async(sel,text)=>{
    const info=await p.evaluate((sel,text)=>{
      const el=[...document.querySelectorAll(sel)].find(x=>x.textContent.trim()===text);
      if(!el) return {found:false};
      const r=el.getBoundingClientRect();
      const cx=r.x+r.width/2, cy=r.y+r.height/2;
      const hit=document.elementFromPoint(cx,cy);
      return {found:true,x:cx,y:cy,w:Math.round(r.width),h:Math.round(r.height),hitIsTarget: hit===el||el.contains(hit), hitText:(hit?.textContent||'').trim().slice(0,30)};
    }, sel, text);
    if(!info.found) return {ok:false,why:'button not found'};
    if(!info.hitIsTarget) return {ok:false,why:'point covered by '+info.hitText};
    await p.mouse.click(info.x,info.y);
    return {ok:true,box:info};
  };
  const a=await clickExact('.sn-finish','Finish Section'); await sleep(500);
  const b1=await p.evaluate(()=>!!document.querySelector('.sn-dlg'));
  const c=await clickExact('.sn-dlg button','Yes, I would like to finish this section'); await sleep(600);
  const d=await p.evaluate(()=>document.querySelector('.sn-dlg')?.innerText.replace(/\n/g,' | ').slice(0,120)||null);
  const e=await clickExact('.sn-dlg button','Finish Section'); await sleep(1400);
  const f=await p.evaluate(()=>({dlg:!!document.querySelector('.sn-dlg'),brk:/Section: Break/.test(document.body.innerText),hd:document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' '),body:document.body.innerText.replace(/\n/g,' | ').slice(0,140)}));
  ok(`${w}: Finish Section opens the confirm`, b1, JSON.stringify(a.box||a));
  ok(`${w}: Yes opens the second confirm`, !!d, d||'');
  ok(`${w}: clicking Finish Section reaches the break`, f.brk, JSON.stringify(f));
  await p.screenshot({path:`/downloads/exam-interface/finish-real-${w}.png`});
  await p.close();
}
await run(1280,900); await run(360,780);
console.log(out.join('\n')); console.log(`\n${out.filter(x=>x.startsWith('PASS')).length}/${out.length} PASS`);
await b.close();
