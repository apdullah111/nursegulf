import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4302);
const file=JSON.parse(fs.readFileSync('public/scholarships/index.json','utf8')).entries;
const byLevel=(l)=>file.filter(e=>l==='all'||String(e.level).toLowerCase().includes(l)).length;
console.log('FILE', file.length, 'masters', byLevel('masters'), 'phd', byLevel('phd'),
  '| funding', ['fully_funded','partial','none'].map(f=>f+'='+file.filter(e=>e.funding_type===f).length).join(' '),
  '| elig', ['yes','conditional','no'].map(v=>v+'='+file.filter(e=>e.eligible_egypt===v).length).join(' '),
  '| countries', new Set(file.map(e=>e.country)).size,
  '| types', [...new Set(file.map(e=>e.type))].join(','),
  '| notopen', file.filter(e=>e.eligible_egypt==='no').map(e=>e.name).join(' / '),
  '| swiss', (file.find(e=>/Swiss Government/i.test(e.name))||{}).eligible_egypt);

const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); const out='/downloads/shots23/'; fs.mkdirSync(out,{recursive:true});
const errs=[];

const measure=()=>{
  const tb=document.querySelector('.tabbar');
  const tbr=tb?tb.getBoundingClientRect():null;
  const navTop=tbr&&tbr.height>0?tbr.top:window.innerHeight;
  const main=document.querySelector('main.wrap');
  const kids=main?[...main.children]:[];
  const last=kids[kids.length-1];
  const lr=last?last.getBoundingClientRect():null;
  const btns=[...document.querySelectorAll('.tabbar button')].map(b=>{
    const r=b.getBoundingClientRect(); const lbl=b.querySelector('.lbl');
    return {t:b.innerText.trim(),w:Math.round(r.width),h:Math.round(r.height),
      lblOverflow:lbl?lbl.scrollWidth-lbl.clientWidth:0};
  });
  const hits=[];
  document.querySelectorAll('main.wrap *').forEach(el=>{
    const r=el.getBoundingClientRect();
    if(r.height===0||r.width===0) return;
    if(r.bottom>navTop+0.5&&r.top<window.innerHeight){
      if(el.children.length===0||/^(BUTTON|A|INPUT)$/.test(el.tagName)) hits.push({tag:el.tagName,cls:String(el.className).slice(0,26),txt:(el.textContent||'').trim().slice(0,30)});
    }
  });
  return {navH:tbr?Math.round(tbr.height):0,navTop:Math.round(navTop),
    navBg:tb?getComputedStyle(tb).backgroundColor:'',navHvar:getComputedStyle(document.documentElement).getPropertyValue('--nav-h').trim(),
    appPadB:getComputedStyle(document.querySelector('.app')).paddingBottom,
    lastTag:last?last.tagName+'.'+String(last.className).slice(0,22):null,
    clearance:lr?Math.round(navTop-lr.bottom):null, hits:hits.slice(0,5), hitCount:hits.length,
    docW:document.documentElement.scrollWidth, btns};
};

for(const vp of [{w:390,h:844,n:'390x844'},{w:390,h:560,n:'390x560'},{w:1280,h:800,n:'1280x800'}]){
  const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(vp.n+' '+e.message));
  await pg.setViewport({width:vp.w,height:vp.h,deviceScaleFactor:1,isMobile:vp.w<820,hasTouch:vp.w<820});
  for(const [name,hash] of [['home','#/'],['learn','#/learn'],['practice','#/practice'],['mock','#/mock'],['mistakes','#/mistakes'],['progress','#/progress'],['jobs','#/jobs'],['scholarships','#/scholarships']]){
    await pg.goto('http://localhost:4302/'+hash,{waitUntil:'networkidle0'}); await wait(450);
    await pg.evaluate(()=>window.scrollTo(0,document.body.scrollHeight)); await wait(250);
    const m=await pg.evaluate(measure);
    console.log(vp.n,name,JSON.stringify({navH:m.navH,pad:m.appPadB,clear:m.clearance,last:m.lastTag,hits:m.hitCount,docW:m.docW,bg:m.navBg}));
    if(vp.n==='390x844'&&(name==='home'||name==='jobs'||name==='scholarships')) await pg.screenshot({path:out+`bottom-${name}-390.png`});
  }
  // scholarship detail bottom
  await pg.goto('http://localhost:4302/#/scholarships',{waitUntil:'networkidle0'}); await wait(500);
  await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(500);
  await pg.evaluate(()=>window.scrollTo(0,document.body.scrollHeight)); await wait(250);
  const dm=await pg.evaluate(()=>{
    const tb=document.querySelector('.tabbar'); const tbr=tb?tb.getBoundingClientRect():null;
    const navTop=tbr&&tbr.height>0?tbr.top:window.innerHeight;
    const sec=document.querySelector('.sch-detail'); const last=[...(sec?sec.children:[])].pop(); const lr=last?last.getBoundingClientRect():null;
    return {last:last?last.tagName+'.'+String(last.className).slice(0,20):null,clear:lr?Math.round(navTop-lr.bottom):null};
  });
  console.log(vp.n,'sch-detail',JSON.stringify(dm));
  if(vp.n==='390x844') await pg.screenshot({path:out+'detail-bottom-390.png'});
  // bar / more sheet
  await pg.goto('http://localhost:4302/#/',{waitUntil:'networkidle0'}); await wait(500);
  const bar=await pg.evaluate(measure);
  console.log(vp.n,'BAR',JSON.stringify({navH:bar.navH,var:bar.navHvar,bg:bar.navBg,btns:bar.btns}));
  if(vp.n==='390x844'){ await pg.screenshot({path:out+'bar-390.png',clip:{x:0,y:844-80,width:390,height:80}}); }
  if(vp.w<820){
    await pg.evaluate(()=>document.querySelector('.more-btn').click()); await wait(450);
    const sheet=await pg.evaluate(()=>{
      const s=document.querySelector('.more-sheet'); const r=s.getBoundingClientRect();
      return {open:!!s, rect:{top:Math.round(r.top),bottom:Math.round(r.bottom),h:Math.round(r.height)},
        vh:window.innerHeight, docW:document.documentElement.scrollWidth,
        groups:[...document.querySelectorAll('.more-group h4')].map(h=>h.innerText),
        items:[...document.querySelectorAll('.more-item')].map(b=>b.innerText.replace(/\n/g,' | ')),
        hasX:!!document.querySelector('.more-x'), scrollable:s.scrollHeight>s.clientHeight};
    });
    console.log(vp.n,'SHEET',JSON.stringify(sheet));
    if(vp.n==='390x844') await pg.screenshot({path:out+'more-390.png'});
    await pg.evaluate(()=>document.querySelector('.more-x').click()); await wait(300);
    const closedX=await pg.evaluate(()=>!document.querySelector('.more-sheet'));
    await pg.evaluate(()=>document.querySelector('.more-btn').click()); await wait(350);
    await pg.evaluate(()=>document.querySelector('.more-scrim').click()); await wait(300);
    const closedScrim=await pg.evaluate(()=>!document.querySelector('.more-sheet'));
    // navigate from sheet to scholarships
    await pg.evaluate(()=>document.querySelector('.more-btn').click()); await wait(350);
    await pg.evaluate(()=>[...document.querySelectorAll('.more-item')].find(b=>/Scholarships/.test(b.innerText)).click()); await wait(700);
    const navTo=await pg.evaluate(()=>({hash:location.hash,sheet:!!document.querySelector('.more-sheet'),h1:document.querySelector('h1')?.innerText}));
    console.log(vp.n,'SHEETCLOSE',JSON.stringify({closedX,closedScrim,navTo}));
  }
  await pg.close();
}

// ---------- scholarships content at 1280 ----------
const pg=await b.newPage(); pg.on('pageerror',e=>errs.push('1280 '+e.message));
await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4302/#/scholarships',{waitUntil:'networkidle0'}); await wait(900);
const top=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  rows:[...document.querySelectorAll('.fund-row')].map(r=>[...r.querySelectorAll('button')].map(b=>b.innerText.replace(/\n/g,' '))),
  count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  note:document.querySelector('.fund-note')?.innerText.replace(/\n/g,' '),
  heads:[...document.querySelectorAll('.sch-h')].map(h=>h.innerText.replace(/\n/g,' ')),
  cards:document.querySelectorAll('.sch-card').length,
}));
console.log('TOP1280',JSON.stringify(top));
await pg.screenshot({path:out+'filters-1280.png'});
// PhD + fully funded
await pg.evaluate(()=>{[...document.querySelectorAll('.fund-row')][0].querySelectorAll('button')[2].click();}); await wait(400);
await pg.evaluate(()=>{[...document.querySelectorAll('.fund-row')][1].querySelectorAll('button')[1].click();}); await wait(500);
const phd=await pg.evaluate(()=>({
  meta:document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '),
  count:document.querySelector('.jobs-count')?.innerText.replace(/\n/g,' '),
  cards:document.querySelectorAll('.sch-card').length,
  first:document.querySelector('.sch-card')?.innerText.replace(/\n/g,' | '),
  levels:[...document.querySelectorAll('.fund-row')][0].innerText.replace(/\n/g,' '),
  funding:[...document.querySelectorAll('.fund-row')][1].innerText.replace(/\n/g,' '),
}));
console.log('PHD',JSON.stringify(phd));
await pg.screenshot({path:out+'phd-full-1280.png'});
await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(600);
const det=await pg.evaluate(()=>({
  h1:document.querySelector('.sch-detail h1')?.innerText,
  badges:[...document.querySelectorAll('.sch-badges .tag, .sch-badges .fund-badge, .sch-badges .elig-badge')].map(x=>x.innerText.trim()),
  order:[...document.querySelectorAll('.sch-fact h4')].map(h=>h.innerText),
  amount:document.querySelectorAll('.sch-fact')[1]?.innerText.replace(/\n/g,' | '),
  duration:[...document.querySelectorAll('.sch-fact')].find(f=>/^Duration/.test(f.innerText))?.innerText.replace(/\n/g,' | '),
  dashes:document.querySelectorAll('.sch-dash').length,
  apply:document.querySelector('.sch-actions a.btn.p')?.getAttribute('href'),
  secondary:document.querySelector('.sch-actions a.btn.s')?.getAttribute('href'),
  checked:document.querySelector('.sch-checked')?.innerText,
}));
console.log('DETAIL',JSON.stringify(det));
await pg.screenshot({path:out+'phd-detail-1280.png',fullPage:true});
// a phd_programme type tag check: back, clear filters, search for a phd_programme entry
await pg.evaluate(()=>document.querySelector('.jobs-back')?.click()); await wait(400);
await pg.evaluate(()=>{document.querySelector('.jobs-clear-all')?.click();}); await wait(400);
const ptype=await pg.evaluate(()=>{
  const cards=[...document.querySelectorAll('.sch-card')];
  return cards.length;
});
console.log('cleared cards',ptype);
// health-sciences entry: field rendered as given
await pg.evaluate(()=>{const i=document.querySelector('.jobs-field-kw input'); i.focus(); i.value='KAUST'; i.dispatchEvent(new Event('input',{bubbles:true}));}); await wait(600);
const hs=await pg.evaluate(()=>({cards:[...document.querySelectorAll('.sch-card')].map(c=>c.querySelector('h3').innerText)}));
console.log('KAUST search',JSON.stringify(hs));
await pg.evaluate(()=>document.querySelector('.sch-card')?.click()); await wait(600);
console.log('KAUST detail',JSON.stringify(await pg.evaluate(()=>({
  h1:document.querySelector('.sch-detail h1')?.innerText,
  field:[...document.querySelectorAll('.sch-fact')].find(f=>/^FIELD OF STUDY/i.test(f.innerText))?.innerText.replace(/\n/g,' | '),
  order:[...document.querySelectorAll('.sch-fact h4')].map(h=>h.innerText),
}))));
await pg.screenshot({path:out+'health-detail-1280.png',fullPage:true});

// desktop nav
await pg.evaluate(()=>window.scrollTo(0,0)); await wait(200);
const desk=await pg.evaluate(()=>({items:[...document.querySelectorAll('.nav-d button')].map(b=>b.innerText),tabbar:getComputedStyle(document.querySelector('.tabbar')).display}));
console.log('DESKTOPNAV',JSON.stringify(desk));
await pg.screenshot({path:out+'nav-1280.png',clip:{x:0,y:0,width:1280,height:110}});
await pg.close();

// ---------- 390 list + a phd_programme detail ----------
const m=await b.newPage(); m.on('pageerror',e=>errs.push('390 '+e.message));
await m.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await m.goto('http://localhost:4302/#/scholarships',{waitUntil:'networkidle0'}); await wait(900);
await m.screenshot({path:out+'list-390.png'});
await m.evaluate(()=>{[...document.querySelectorAll('.fund-row')][0].querySelectorAll('button')[2].click();}); await wait(500);
await m.screenshot({path:out+'phd-390.png'});
const ptypeEntry=file.find(e=>e.type==='phd_programme');
console.log('phd_programme sample',ptypeEntry&&ptypeEntry.name);
// open the entry whose name matches the first phd_programme in the file
const opened=await m.evaluate((nm)=>{
  const cards=[...document.querySelectorAll('.sch-card')];
  const c=cards.find(x=>x.querySelector('h3')?.innerText.trim()===nm)||cards[0];
  c.click(); return true;
}, ptypeEntry.name);
await wait(600);
const pdet=await m.evaluate(()=>({h1:document.querySelector('.sch-detail h1')?.innerText,
  badges:[...document.querySelectorAll('.sch-badges .tag')].map(x=>x.innerText),
  field:document.querySelector('.sch-detail-sub')?.innerText}));
console.log('PHDTYPE DETAIL',JSON.stringify(pdet));
await m.screenshot({path:out+'phd-type-detail-390.png',fullPage:true});
await m.evaluate(()=>window.scrollTo(0,0)); await wait(200);
await m.evaluate(()=>window.scrollTo(0,document.body.scrollHeight)); await wait(250);
await m.screenshot({path:out+'phd-type-detail-bottom-390.png'});
await m.close();
console.log('ERRORS',JSON.stringify(errs));
await b.close(); srv.close();
