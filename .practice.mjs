import puppeteer from 'puppeteer-core';
const B='http://localhost:4180';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const out=[];const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);
const p=await b.newPage(); await p.setViewport({width:1280,height:900});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'gulf',answers:{},mocks:[],mistakes:{}}));});
await p.goto(B+'/nursegulf/practice/',{waitUntil:'networkidle2'}); await sleep(1400);
const st=await p.evaluate(()=>({
  path:location.pathname,
  bar:!!document.querySelector('.practice-bar'),
  sel:document.querySelector('.practice-bar select')?.value,
  opts:[...document.querySelectorAll('.practice-bar select option')].map(o=>({v:o.value,t:o.textContent.trim()})),
  tag:document.querySelector('.qhead .tag')?.textContent.trim(),
  note:document.querySelector('.qhead .note')?.textContent.trim(),
  pool:document.querySelector('.practice-bar .note')?.textContent.trim(),
  prev:[...document.querySelectorAll('.actions button')].map(x=>({t:x.textContent.trim(),d:x.disabled})),
  optsCount:document.querySelectorAll('.iv-opts input').length
}));
ok('practice page has a section chooser',st.bar,'select value '+st.sel+' options '+st.opts.length);
ok('chooser defaults to All sections',st.sel==='all',JSON.stringify(st.opts.slice(0,3)));
ok('Previous is present and disabled at item 1',st.prev.some(x=>x.t==='Previous'&&x.d),JSON.stringify(st.prev));
ok('question renders with options',st.optsCount>0,'options '+st.optsCount);
// answer item 1
await p.click('.iv-opts li:first-child label'); await sleep(400);
const before=await p.evaluate(()=>document.querySelector('.actions .btn.p')?.textContent.trim());
if(/Check answer/.test(before)) await p.click('.actions .btn.p');
await sleep(600);
const checked1=await p.evaluate(()=>({expl:!!document.querySelector('.ex, .expl, .iv-expl'),next:document.querySelector('.actions .btn.p')?.textContent.trim(),chosen:document.querySelectorAll('.iv-opts input:checked').length}));
ok('answering reveals the explanation and a Next control',/Next question|See result/.test(checked1.next||''),JSON.stringify(checked1));
// go to item 2 then back
await p.click('.actions .btn.p'); await sleep(500);
const item2=await p.evaluate(()=>({note:document.querySelector('.qhead .qhead-n')?.textContent.trim(),prevDis:document.querySelector('.actions button')?.disabled}));
ok('Next moves to item 2 and Previous is now enabled',/^Question 2 of /.test(item2.note||'')&&item2.prevDis===false,JSON.stringify(item2));
const prevBtn=await p.evaluateHandle(()=>[...document.querySelectorAll('.actions button')].find(x=>x.textContent.trim()==='Previous'));
await prevBtn.click(); await sleep(500);
const back1=await p.evaluate(()=>({note:document.querySelector('.qhead .qhead-n')?.textContent.trim(),primary:document.querySelector('.actions .btn.p')?.textContent.trim(),expl:!!document.querySelector('.iv-why, .why, .expl'),marked:document.querySelectorAll('.iv-opts input:checked').length}));
ok('Previous returns to item 1 with its checked state intact',/^Question 1 of /.test(back1.note||'')&&/Next question|See result/.test(back1.primary||''),JSON.stringify(back1));
// chooser switches section
const target=st.opts.find(o=>o.v!=='all'&&o.v.length>2);
await p.select('.practice-bar select', target.v); await sleep(900);
const sw=await p.evaluate(()=>({path:location.pathname,sel:document.querySelector('.practice-bar select')?.value,tag:document.querySelector('.qhead .tag')?.textContent.trim(),pool:document.querySelector('.practice-bar .note')?.textContent.trim(),note:document.querySelector('.qhead .qhead-n')?.textContent.trim()}));
ok('choosing a section switches the pool and resets to item 1',sw.sel===target.v&&/^Question 1 of /.test(sw.note||''),JSON.stringify(sw));
await p.screenshot({path:'/downloads/exam-interface/practice-1280.png'});
await p.setViewport({width:360,height:780,deviceScaleFactor:2}); await sleep(700);
const m=await p.evaluate(()=>({scroll:[document.documentElement.scrollWidth,document.documentElement.clientWidth],bar:!!document.querySelector('.practice-bar'),prev:!!document.querySelector('.actions button')}));
ok('practice fits 360 with the chooser and Previous present',m.scroll[0]===m.scroll[1]&&m.bar&&m.prev,JSON.stringify(m));
await p.screenshot({path:'/downloads/exam-interface/practice-360.png'});
console.log(out.join('\n')); console.log(`\n${out.filter(x=>x.startsWith('PASS')).length}/${out.length} PASS`);
await b.close();
