import fs from 'fs';
import puppeteer from 'puppeteer-core';
const seed=fs.readFileSync('/tmp/seed2.json','utf8');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
// A: seeded profile, set before any page script runs
const p1=await b.newPage();
await p1.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await p1.evaluateOnNewDocument(s=>{try{localStorage.setItem('ng.store.v2',s)}catch(e){}}, seed);
await p1.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await p1.evaluate(()=>{const c=document.querySelector('.ana-card--wide'); if(c) c.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,3500));
const m=await p1.evaluate(()=>{const areas=[...document.querySelectorAll('.ana-area')].map(li=>{const tr=li.querySelector('.ana-track'),fill=li.querySelector('.ana-fill'),mark=li.querySelector('.ana-mark');
  const trr=tr.getBoundingClientRect(),fr=fill.getBoundingClientRect(),mr=mark?mark.getBoundingClientRect():null;
  return {n:li.querySelector('.ana-area-name').textContent, nums:li.querySelector('.ana-area-nums').innerText.replace(/\s+/g,' '),
    fill:Math.round(fr.width/trr.width*100), mark:mr?Math.round((mr.left+mr.width/2-trr.left)/trr.width*100):null,
    markW:mr?Math.round(mr.width):null, markH:mr?Math.round(mr.height):null, trackH:Math.round(trr.height),
    color:mark?getComputedStyle(mark).backgroundColor:null};});
  return {kept:Object.keys(JSON.parse(localStorage.getItem('ng.store.v2')).answers).length, areas};});
console.log('seeded:',JSON.stringify(m));
const card=await p1.$('.ana-card--wide'); if(card) await card.screenshot({path:'/downloads/ana-ember-filled-390.png'});
const row=await p1.$('.ana-area:nth-child(2)'); if(row) await row.screenshot({path:'/downloads/ana-ember-row-390.png'});
// B: empty profile
const p2=await b.newPage();
await p2.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
await p2.goto('https://apdullah111.github.io/nursegulf/progress/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await p2.evaluate(()=>{const c=document.querySelector('.ana-card--wide'); if(c) c.scrollIntoView({block:'center'});});
await new Promise(r=>setTimeout(r,3000));
console.log('empty:',JSON.stringify(await p2.evaluate(()=>({marks:document.querySelectorAll('.ana-mark').length, areas:document.querySelectorAll('.ana-area').length, sw:document.documentElement.scrollWidth}))));
const card2=await p2.$('.ana-card--wide'); if(card2) await card2.screenshot({path:'/downloads/ana-ember-empty-390.png'});
await b.close();
