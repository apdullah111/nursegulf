/* NOTE: these suites serve /tmp/liveB, a copy of dist that is refreshed by hand.
   Refresh it (rm -rf /tmp/liveB && cp -a dist /tmp/liveB) after every build, or a stale copy
   will make this suite lie about code you just wrote. */
import puppeteer from 'puppeteer-core';
const B='http://localhost:4180';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const out=[];const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const seed=async(p,t='gulf')=>p.evaluateOnNewDocument(tk=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:tk,answers:{},mocks:[],mistakes:{}}));},t);
const clickText=async(p,sel,t)=>{const hs=await p.$$(sel);for(const h of hs){if((await p.evaluate(e=>e.textContent.trim(),h))===t){await h.click();return true;}}return false;};
const realClick=async(p,sel,text)=>{const info=await p.evaluate((sel,text)=>{const el=[...document.querySelectorAll(sel)].find(x=>x.textContent.trim()===text);if(!el)return{found:false};const r=el.getBoundingClientRect();const cx=r.x+r.width/2,cy=r.y+r.height/2;const hit=document.elementFromPoint(cx,cy);return{found:true,x:cx,y:cy,ok:hit===el||el.contains(hit)};},sel,text);if(!info.found)throw new Error('button not found: '+text);if(!info.ok)throw new Error('point covered for: '+text);await p.mouse.click(info.x,info.y);return true;};
const hd=async p=>p.evaluate(()=>{const l=document.querySelector('.sn-hd-left')?.innerText.replace(/\n/g,' ').trim()||'';const c=document.querySelector('.sn-hd-digits')?.textContent.trim()||'';return {l,c};});
const shell=async p=>p.evaluate(()=>({exam:!!document.querySelector('.sn, .ex-shell'),path:location.pathname}));
{const p=await b.newPage();await p.setViewport({width:1280,height:900});await seed(p);
 await p.goto(B+'/nursegulf/mock/',{waitUntil:'networkidle2'});await sleep(900);
 const t=await p.evaluate(()=>[...document.querySelectorAll('.topic .tag')].map(e=>e.textContent.trim()));
 ok('gulf quick mock card',t[0]==='20 items · two blocks of 10 · 12 min each',t[0]);
 ok('gulf half mock card',t[1]==='100 items · two blocks of 50 · 60 min each',t[1]);
 ok('gulf full simulation card',t[2]==='200 items · two blocks of 100 · 120 min each',t[2]);
 await clickText(p,'button','NCLEX-RN');await sleep(800);
 const t2=await p.evaluate(()=>[...document.querySelectorAll('.topic .tag')].map(e=>e.textContent.trim()));
 ok('nclex card is not split',t2[0]==='20 items · 48 min',t2[0]);
 await p.close();}
{const p=await b.newPage();await p.setViewport({width:1280,height:900});await seed(p);
 await p.goto(B+'/nursegulf/mock/',{waitUntil:'networkidle2'});await sleep(900);
 await clickText(p,'button','Start');await p.waitForSelector('.sn-hd',{timeout:10000});await sleep(600);
 const h1=await hd(p);
 ok('block 1 header is Question 1 / Section 1',/Question: 1/.test(h1.l)&&/Section: 1/.test(h1.l),h1.l);
 ok('block 1 clock is 12 minutes',/^00:11:5\d|^00:12:00/.test(h1.c),h1.c);
 ok('restored shell: navigator, progress and candidate strip',await p.evaluate(()=>/Progress \d+%/.test(document.body.innerText)&&/Candidate:/.test(document.body.innerText)));
 await realClick(p,'.sn-finish','Finish Section');await sleep(500);
 ok('Finish Section asks to confirm',await p.evaluate(()=>!!document.querySelector('.sn-dlg')));
 await realClick(p,'.sn-dlg-btn','Yes, I would like to finish this section');await sleep(500);
 await realClick(p,'.sn-dlg-btn','Finish Section');await sleep(1200);
 const brk=await p.evaluate(()=>document.body.innerText);
 ok('finishing block 1 reaches the break screen',/Section: Break/.test(brk),brk.slice(0,40).replace(/\n/g,' | '));
 ok('the break says block 2 gets 12 minutes',/Block 2 time\s*00:12:00/.test(brk),(brk.match(/Block 2 time\s*\d+:\d+:\d+/)||[''])[0]);
 await clickText(p,'button','Next');await sleep(1500);
 const h2=await hd(p);
 ok('block 2 opens on its first item, not the review table',/Question: 1/.test(h2.l)&&/Section: 2/.test(h2.l)&&!(await p.evaluate(()=>!!document.querySelector('.sn-review'))),h2.l);
 ok('block 2 clock is 12 minutes',/^00:11:5\d|^00:12:00/.test(h2.c),h2.c);
 ok('block 2 offers Finish Test',await p.evaluate(()=>/Finish Test/.test(document.body.innerText)));
 await p.close();}
{const p=await b.newPage();await p.setViewport({width:1280,height:900});await seed(p);
 await p.goto(B+'/nursegulf/mock/',{waitUntil:'networkidle2'});await sleep(800);
 await clickText(p,'button','Start');await p.waitForSelector('.sn-hd',{timeout:10000});await sleep(600);
 ok('exam running before reload',(await shell(p)).exam);
 await p.reload({waitUntil:'networkidle2'});await sleep(900);
 ok('F5 mid-exam still resumes',(await shell(p)).exam);
 await p.goBack({waitUntil:'networkidle2'}).catch(()=>{});await sleep(900);
 ok('back leaves and does not reopen',!(await shell(p)).exam,JSON.stringify(await shell(p)));
 await p.goForward({waitUntil:'networkidle2'}).catch(()=>{});await sleep(900);
 ok('forward does not reopen either',!(await shell(p)).exam);
 await p.goto(B+'/nursegulf/mock/',{waitUntil:'networkidle2'});await sleep(900);
 ok('a plain navigation does not reopen a live attempt',!(await shell(p)).exam);
 await p.reload({waitUntil:'networkidle2'});await sleep(900);
 ok('a reload does reopen it',(await shell(p)).exam);
 // separation: the SNLE shell must carry none of the NCLEX client's furniture or palette
 const sepSn=await p.evaluate(()=>{
   const blue=['rgb(0, 109, 170)','rgb(128, 174, 225)'];
   const els=[...document.querySelectorAll('.sn, .sn *')];
   const blueHit=els.filter(e=>{const c=getComputedStyle(e);return blue.includes(c.backgroundColor)||blue.includes(c.color)||blue.includes(c.borderTopColor);}).map(e=>e.className).slice(0,4);
   return {nc:!!document.querySelector('.nc'),ncTitle:!!document.querySelector('.nc-title'),ncGutter:!!document.querySelector('.nc-gutter'),
           blueHit, rail:!!document.querySelector('.sn-rail'), strip:(()=>{const e=document.querySelector('.sn-strip');return e?getComputedStyle(e).backgroundColor:null;})()};
 });
 ok('SNLE shell carries no NCLEX furniture or Pearson blue', !sepSn.nc && !sepSn.ncTitle && !sepSn.ncGutter && sepSn.blueHit.length===0, JSON.stringify(sepSn));
 ok('SNLE shell is present and green, not empty', sepSn.rail && sepSn.strip==='rgb(140, 198, 63)', JSON.stringify({rail:sepSn.rail,strip:sepSn.strip}));
 await p.close();
 // the opening screen must never reach an exam: a fresh session going straight to each exam route
 // has to find the overlay gone from the DOM, not merely invisible
 const pIntro = await b.newPage(); await pIntro.setViewport({width:1280,height:900});
 for (const route of ['/nursegulf/exam/','/nursegulf/mock/']) {
   await pIntro.goto(B+route,{waitUntil:'domcontentloaded'}); await sleep(700);
   const g = await pIntro.evaluate(()=>({el:!!document.getElementById('ng-intro'),cls:document.documentElement.className}));
   ok('opening screen never reaches '+route, g.el===false && !/ng-intro-on/.test(g.cls), JSON.stringify(g));
 }
 // positive control, so the two checks above cannot pass by the intro simply never working
 const pRoot = await b.newPage(); await pRoot.setViewport({width:1280,height:900});
 await pRoot.goto(B+'/nursegulf/',{waitUntil:'domcontentloaded'}); await sleep(400);
 const gr = await pRoot.evaluate(()=>({el:!!document.getElementById('ng-intro'),on:/ng-intro-on/.test(document.documentElement.className)}));
 ok('opening screen does show on a first open of the root', gr.el===true && gr.on, JSON.stringify(gr));
 await pRoot.close(); await pIntro.close();}
console.log(out.join('\n'));
console.log(`\n${out.filter(x=>x.startsWith('PASS')).length}/${out.length} PASS`);
await b.close();
