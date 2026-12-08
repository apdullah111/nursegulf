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
const started=await p.evaluate(()=>{const card=[...document.querySelectorAll('.topic')].find(c=>/Case study set/.test(c.innerText));const btn=card&&[...card.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');if(btn){btn.click();return true;}return false;});
ok('case study card starts', started);
await sleep(2500);
const s=await p.evaluate(()=>({
  nc:!!document.querySelector('.nc'),
  chip:document.querySelector('.nc-case')?.textContent.trim(),
  tabs:[...document.querySelectorAll('.nc-tab')].map(t=>t.textContent.trim()),
  tabSelected:document.querySelector('.nc-tab.on')?.textContent.trim(),
  exhibit:(document.querySelector('.nc-exhibit')?.textContent||'').slice(0,60),
  counter:document.querySelector('.nc-count')?.textContent,
  promptAboutTabs:/open (all|every) (of the )?tabs/i.test(document.body.innerText),
  hasPrevious:/Previous/.test(document.body.innerText),
  hasFinish:/Finish Section|Finish Test/.test(document.body.innerText),
  stem:(document.querySelector('.nc-stem')?.textContent||'').slice(0,50)
}));
console.log('CASE:', JSON.stringify(s));
ok('a case set opens in the NCLEX driver', s.nc);
ok('the gutter carries the case chip', /Case Study Screen 1 of \d+/.test(s.chip||''), s.chip);
ok('exhibits are behind tabs', s.tabs.length>=2, JSON.stringify(s.tabs));
ok('one tab is open and the rest are not forced', !!s.tabSelected && s.exhibit.length>0, s.tabSelected);
ok('nothing tells the candidate to open every tab', !s.promptAboutTabs);
ok('the counter counts the set, not 150', /^1 of \d+$/.test(s.counter||'') && !/of 150$/.test(s.counter||''), s.counter);
ok('still no Previous and no Finish', !s.hasPrevious && !s.hasFinish);
// open a different exhibit tab with a real click
if (s.tabs.length>1) { await realClick(p,'.nc-tab',new RegExp('^'+s.tabs[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')); await sleep(400);
  const t2=await p.evaluate(()=>({sel:document.querySelector('.nc-tab.on')?.textContent.trim(),ex:(document.querySelector('.nc-exhibit')?.textContent||'').slice(0,40)}));
  ok('clicking a tab opens that exhibit', t2.sel===s.tabs[1], JSON.stringify(t2)); }
// answer and advance within the set
const firstOpt=await p.evaluate(()=>{const el=document.querySelector('.nc-opt');const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
await p.mouse.click(firstOpt.x,firstOpt.y); await sleep(300);
await realClick(p,'.nc-next',/Next/); await sleep(800);
const adv=await p.evaluate(()=>({chip:document.querySelector('.nc-case')?.textContent.trim(),counter:document.querySelector('.nc-count')?.textContent,prev:/Previous/.test(document.body.innerText)}));
ok('Next moves to the next screen of the same case', /Screen 2 of/.test(adv.chip||''), JSON.stringify(adv));
ok('the counter advances with the set', /^2 of \d+$/.test(adv.counter||''), adv.counter);
await p.screenshot({path:'/downloads/exam-interface/nclex-case-1280.png'});
await p.setViewport({width:360,height:780,deviceScaleFactor:2}); await sleep(700);
const m=await p.evaluate(()=>({scroll:[document.documentElement.scrollWidth,document.documentElement.clientWidth],chip:document.querySelector('.nc-case')?.textContent.trim(),tabs:document.querySelectorAll('.nc-tab').length}));
ok('the case set fits 360 with its chip and tabs', m.scroll[0]===m.scroll[1]&&!!m.chip&&m.tabs>0, JSON.stringify(m));
await p.screenshot({path:'/downloads/exam-interface/nclex-case-360.png'});
console.log(out.join('\n')); console.log(`\n${out.filter(x=>x.startsWith('PASS')).length}/${out.length} PASS`);
await b.close();
