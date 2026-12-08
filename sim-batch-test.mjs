import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4973;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');
  /* The site's account gate intercepts every click until a session is verified, which a
     local harness cannot have. It is neutralised in this served copy ONLY, so the sim's
     own controls can be driven; nothing is written to the repo and nothing ships. The
     signed-in preview is where the real, gated path gets verified. */
  let buf=fs.readFileSync(f);
  if(f.endsWith('ng-auth.js')) buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));
  r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});

async function enter(pg){
  await pg.waitForSelector('.sim-begin',{timeout:15000}); await wait(900);
  for(let i=0;i<8;i++){
    const st=await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sim-modal')].find(x=>/Before you begin|Create your account/i.test(x.textContent));return {block:!!m, which:m?(/Create your account/i.test(m.textContent)?'gate':'pre'):'', bay:!!document.querySelector('.sim-bay-photo')};});
    if(st.bay&&!st.block){await wait(800);return;}
    if(st.which==='gate'){await pg.evaluate(()=>document.querySelector('.ng-overlay[data-open] [aria-label="Close"]')?.click());await wait(1000);continue;}
    if(st.which==='pre'){await pg.evaluate(()=>document.querySelector('.sim-begin')?.click());await wait(1200);continue;}
    await wait(400);
  }
  throw new Error('did not reach the bay');
}
const center=(pg,sel)=>pg.evaluate((s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),w:Math.round(r.width),h:Math.round(r.height)};},sel);
const tileByText=(pg,re)=>pg.evaluate((r)=>{const e=[...document.querySelectorAll('.sim-items .sim-item')].find(x=>new RegExp(r,'i').test(x.textContent)); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),t:e.textContent.trim().slice(0,30),hit:(document.elementFromPoint(Math.round(b.x+b.width/2),Math.round(b.y+b.height/2))||{}).className};},re.source);

for (const vp of [{w:360,h:800,n:'360'},{w:1280,h:900,n:'1280'}]) {
  const pg=await b.newPage();
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:2,isMobile:vp.w<500,hasTouch:vp.w<500});
  pg.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,160)));
  await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
  await enter(pg);
  console.log(vp.n,'SOUNDBTN', JSON.stringify(await center(pg,'.sim-soundbtn')));

  // --- cannula, through the drop sheet
  await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(x=>/Lines and access/i.test(x.textContent)); t.scrollIntoView({block:'center'}); t.click();});
  await wait(600);
  // on a phone the cupboard is a drawer inside the bay: open it before reaching in
  if (vp.n < 900) {
    const opened = await pg.evaluate(()=>{const e=document.querySelector('.sim-cabtab'); if(!e) return false; e.click(); return true;});
    await wait(500);
    console.log('drawer', opened, JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-shelf').className)));
  }
  console.log(vp.n,'ITEMS', JSON.stringify(await pg.evaluate(()=>({sel:[...document.querySelectorAll('.sim-cats button')].filter(x=>x.getAttribute('aria-selected')==='true').map(x=>x.textContent.trim()), items:[...document.querySelectorAll('.sim-items .sim-item')].map(x=>x.querySelector('b')?.textContent)}))));
  let tile = await tileByText(pg,/cannula/); console.log(vp.n,'TILE', JSON.stringify(tile));
  await pg.mouse.move(tile.x,tile.y); await pg.mouse.down(); await wait(350);
  const sheet = await pg.evaluate(()=>({open:!!document.querySelector('.sim-sheet'), zones:[...document.querySelectorAll('[data-drop]')].map(z=>z.getAttribute('data-drop')), zoneH:document.querySelector('[data-drop]')?.getBoundingClientRect().height||0, bayVisible: (()=>{const r=document.querySelector('.sim-bay').getBoundingClientRect(); return r.top>0 && r.bottom<innerHeight;})()}));
  console.log(vp.n,'SHEET', JSON.stringify(sheet));
  await pg.screenshot({path:`/tmp/sheet-${vp.n}.png`});
  const zone = await center(pg,'[data-drop="hand"]');
  if(!zone) throw new Error('no hand zone');
  for(let i=1;i<=10;i++){ await pg.mouse.move(tile.x+(zone.x-tile.x)*i/10, tile.y+(zone.y-tile.y)*i/10); await wait(30); }
  await wait(150);
  console.log(vp.n,'AT-POINTER', JSON.stringify(await pg.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y); const z=e&&e.closest?e.closest('[data-drop]'):null; return {tag:e?e.tagName:null, cls:(e&&(typeof e.className==='string'?e.className:e.className.baseVal))||'', zone:z?z.getAttribute('data-drop'):null, sheet:!!document.querySelector('.sim-sheet')};},[zone.x,zone.y])));
  await pg.mouse.up(); await wait(900);
  console.log(vp.n,'CAN', await pg.evaluate(()=>document.querySelector('.sim-toast')?.textContent||'no-toast'));

  // --- bag, through the drop sheet
  await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(x=>/Fluids/i.test(x.textContent)); t.scrollIntoView({block:'center'}); t.click();});
  await wait(700);
  tile = await tileByText(pg,/crystalloid/); console.log(vp.n,'TILE2', JSON.stringify(tile));
  await pg.mouse.move(tile.x,tile.y); await pg.mouse.down(); await wait(300);
  const zone2 = await center(pg,'[data-drop="hook"]');
  if(!zone2) throw new Error('no hook zone: '+JSON.stringify(await pg.evaluate(()=>[...document.querySelectorAll('[data-drop]')].map(z=>z.getAttribute('data-drop')))));
  for(let i=1;i<=10;i++){ await pg.mouse.move(tile.x+(zone2.x-tile.x)*i/10, tile.y+(zone2.y-tile.y)*i/10); await wait(30); }
  await wait(150);
  console.log(vp.n,'AT-POINTER2', JSON.stringify(await pg.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y); const z=e&&e.closest?e.closest('[data-drop]'):null; return {tag:e?e.tagName:null, cls:(e&&(typeof e.className==='string'?e.className:e.className.baseVal))||'', zone:z?z.getAttribute('data-drop'):null};},[zone2.x,zone2.y])));
  await pg.mouse.up(); await wait(900);
  console.log(vp.n,'BAG', await pg.evaluate(()=>document.querySelector('.sim-toast')?.textContent||'no-toast'));
  await wait(2500);
  const geo = await pg.evaluate(()=>{
    const R=(s)=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)};};
    const body=document.querySelector('.sim-bag-body'); const br=body?body.getBoundingClientRect():null;
    return {bagHit:R('.sim-bag'), bagFilm:br?{x:+br.x.toFixed(1),y:+br.y.toFixed(1),w:+br.width.toFixed(1),h:+br.height.toFixed(1)}:null, on:!!document.querySelector('.sim-bag.on'), scrollY:Math.round(scrollY)};
  });
  console.log(vp.n,'GEO', JSON.stringify(geo));
  await pg.evaluate(()=>window.scrollTo(0,0)); await wait(600);
  await pg.screenshot({path:`/tmp/bag-${vp.n}.png`});
  /* take it down with one press on the bag, which is now on the left of the pole */
  // on a phone the drawer covers the bed: close it before reaching for the bag
  if (vp.n < 900) { await pg.evaluate(()=>{const t=document.querySelector('.sim-cabtab'); if(t && document.querySelector('.sim-shelf').classList.contains('open')) t.click();}); await wait(500); }
  const bagBox = await center(pg,'.sim-bag.on');
  if(!bagBox) throw new Error('bag vanished before take-down');
  await pg.mouse.click(bagBox.x, bagBox.y); await wait(900);
  console.log(vp.n,'TAKEDOWN', JSON.stringify(await pg.evaluate(()=>({stillOn:!!document.querySelector('.sim-bag.on'), line:!!document.querySelector('.sim-line'), log:(document.querySelector('.sim-log')||{}).innerText.replace(/\n/g,' | ')}))));
  await pg.close();
}
await b.close(); srv.close();
