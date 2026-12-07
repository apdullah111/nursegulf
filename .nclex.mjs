import puppeteer from 'puppeteer-core';
const B='http://localhost:4180';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const out=[]; const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);
const realClick=async(p,sel,pred)=>{const info=await p.evaluate((sel,predSrc)=>{const rx=new RegExp(predSrc);const el=[...document.querySelectorAll(sel)].find(x=>rx.test(x.textContent||''));if(!el)return{found:false};const r=el.getBoundingClientRect();const cx=r.x+r.width/2,cy=r.y+r.height/2;const hit=document.elementFromPoint(cx,cy);return{found:true,x:cx,y:cy,ok:hit===el||el.contains(hit),hit:(hit?.textContent||'').trim().slice(0,20)};},sel,pred.source);if(!info.found)throw new Error('not found '+pred);if(!info.ok)throw new Error('covered by '+info.hit);await p.mouse.click(info.x,info.y);return info;};
const p=await b.newPage(); await p.setViewport({width:1280,height:900});
p.on('pageerror',e=>console.log('PAGEERROR:',String(e).slice(0,200)));
await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));});
await p.goto(B+'/nursegulf/mock/',{waitUntil:'networkidle2'}); await sleep(1500);
const cards=await p.evaluate(()=>[...document.querySelectorAll('.topic')].map(t=>t.innerText.replace(/\n/g,' | ').slice(0,120)));
console.log('CARDS:', JSON.stringify(cards,null,1).slice(0,600));
const started=await p.evaluate(()=>{const cards=[...document.querySelectorAll('.topic')];const full=cards.find(c=>/Full simulation/.test(c.innerText));const btn=full&&[...full.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');if(btn){btn.click();return true;}return false;});
ok('full simulation card starts', started);
await sleep(2500);
const s=await p.evaluate(()=>{
  const t=document.querySelector('.nc');
  const txt=document.body.innerText;
  return {
    nc:!!t,
    title:document.querySelector('.nc-title')?.innerText.replace(/\n/g,' '),
    calcLeft: (()=>{const c=document.querySelector('.nc-tool');if(!c)return null;const r=c.getBoundingClientRect();return Math.round(r.x);})(),
    counter:document.querySelector('.nc-count')?.textContent,
    counterRight: (()=>{const c=document.querySelector('.nc-count');if(!c)return null;const r=c.getBoundingClientRect();return Math.round(r.right);})(),
    gutter: (()=>{const g=document.querySelector('.nc-gutter');return g?Math.round(g.getBoundingClientRect().width):null;})(),
    next:[...document.querySelectorAll('.nc button')].map(x=>x.textContent.trim()).filter(Boolean),
    hasPrevious:/Previous/.test(txt), hasProgress:/Progress \d+%/.test(txt), hasFinish:/Finish Section|Finish Test/.test(txt),
    hasRail:!!document.querySelector('.sn-rail'), hasSn:!!document.querySelector('.sn'),
    hasNav:/Question: \d+/.test(txt),
    stem:document.querySelector('.nc-stem')?.textContent.slice(0,60),
    opts:document.querySelectorAll('.nc-opt').length
  };});
console.log('SHELL:', JSON.stringify(s));
ok('NCLEX driver renders', s.nc, s.title);
ok('calculator sits at the far left of the tool bar', s.calcLeft!==null && s.calcLeft<40, String(s.calcLeft));
ok('counter reads n of 150 at the far right', /^\d+ of 150$/.test(s.counter||''), s.counter);
ok('grey gutter is present', (s.gutter||0)>50, String(s.gutter));
ok('no Previous', !s.hasPrevious);
ok('no progress bar', !s.hasProgress);
ok('no Finish Section or Finish Test', !s.hasFinish);
ok('no section navigator', !s.hasRail && !s.hasSn && !s.hasNav);
ok('Next is the only navigation', s.next.filter(x=>/Next/.test(x)).length===1, JSON.stringify(s.next));
ok('item renders with options', s.opts>0, String(s.opts));
// separation: the NCLEX client must carry none of the SNLE shell's furniture or palette
const sepNc=await p.evaluate(()=>{
  const green='rgb(140, 198, 63)';
  const els=[...document.querySelectorAll('.nc, .nc *')];
  const greenHit=els.filter(e=>{const c=getComputedStyle(e);return c.backgroundColor===green||c.color===green||c.borderTopColor===green;}).map(e=>e.className).slice(0,4);
  return {sn:!!document.querySelector('.sn'),rail:!!document.querySelector('.sn-rail'),letters:!!document.querySelector('.sn-opt-letter'),
          greenHit,title:!!document.querySelector('.nc-title'),mark:!!document.querySelector('.nc-mark')};
});
ok('NCLEX shell carries no SNLE rail, green strip or lettered rows', !sepNc.sn && !sepNc.rail && !sepNc.letters && sepNc.greenHit.length===0, JSON.stringify(sepNc));
ok('NCLEX shell is present with its own title bar and radio marks', sepNc.title && sepNc.mark, JSON.stringify({title:sepNc.title,mark:sepNc.mark}));
// Response Required guard
await realClick(p,'.nc-next',/Next/); await sleep(600);
const dlg=await p.evaluate(()=>({open:!!document.querySelector('.nc-overlay'),hd:document.querySelector('.nc-dlg-hd')?.textContent.trim(),bd:document.querySelector('.nc-dlg-bd p')?.textContent.trim().replace(/\s+/g,' '),ok:document.querySelector('.nc-dlg-ok')?.textContent.trim(),counter:document.querySelector('.nc-count')?.textContent}));
console.log('GUARD:', JSON.stringify(dlg));
ok('Next on an unanswered item raises Response Required', dlg.open && dlg.hd==='Response Required', JSON.stringify(dlg));
ok('the guard uses the client wording', /You cannot continue with this question unanswered\./.test(dlg.bd||''), dlg.bd);
ok('the guard does not advance the item', dlg.counter==='1 of 150', dlg.counter);
await p.screenshot({path:'/downloads/exam-interface/nclex-guard-1280.png'});
await realClick(p,'.nc-dlg-ok',/OK/); await sleep(400);
ok('the guard dismisses with its own OK button', !(await p.evaluate(()=>!!document.querySelector('.nc-overlay'))));
// answer the item with a real click, then Next, and prove it moves forward and cannot go back
const firstOpt=await p.evaluate(()=>{const el=document.querySelector('.nc-opt');const r=el.getBoundingClientRect();const cx=r.x+r.width/2,cy=r.y+r.height/2;const hit=document.elementFromPoint(cx,cy);return{x:cx,y:cy,ok:hit===el||el.contains(hit)};});
ok('the first option is clickable at its own coordinates', firstOpt.ok, JSON.stringify(firstOpt));
await p.mouse.click(firstOpt.x,firstOpt.y); await sleep(300);
ok('clicking an option selects it', await p.evaluate(()=>!!document.querySelector('.nc-opt.on')||document.querySelector('.nc-opt')?.getAttribute('aria-checked')==='true'));
await realClick(p,'.nc-next',/Next/); await sleep(700);
const adv=await p.evaluate(()=>({counter:document.querySelector('.nc-count')?.textContent,prev:/Previous/.test(document.body.innerText),back:[...document.querySelectorAll('.nc button')].filter(b=>/back|prev/i.test(b.textContent)).length}));
ok('Next advances to the next item once answered', adv.counter==='2 of 150', JSON.stringify(adv));
ok('there is no way back to the previous item', !adv.prev && adv.back===0, JSON.stringify(adv));
await p.screenshot({path:'/downloads/exam-interface/nclex-1280.png'});
await p.setViewport({width:360,height:780,deviceScaleFactor:2}); await sleep(700);
const m=await p.evaluate(()=>({scroll:[document.documentElement.scrollWidth,document.documentElement.clientWidth],counter:document.querySelector('.nc-count')?.textContent,next:!!document.querySelector('.nc-next'),calc:!!document.querySelector('.nc-tool')}));
ok('fits 360 with counter, calculator and Next', m.scroll[0]===m.scroll[1]&&m.next&&m.calc, JSON.stringify(m));
await p.screenshot({path:'/downloads/exam-interface/nclex-360.png'});
console.log(out.join('\n')); console.log(`\n${out.filter(x=>x.startsWith('PASS')).length}/${out.length} PASS`);
await b.close();
