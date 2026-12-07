// Feed check: node feedcheck.mjs /path/to/index.json [shotsDir]
// Serves the real file as jobs/index.json, walks the page, and compares what the UI shows
// against the file itself: per-country counts, total, dropped rows, and that every row links out.
import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const feedPath=process.argv[2]; const out=process.argv[3]||'/downloads/shots19/';
if(!feedPath||!fs.existsSync(feedPath)){ console.log('usage: node feedcheck.mjs /path/index.json [shotsDir]'); process.exit(1); }
const raw=fs.readFileSync(feedPath,'utf8');
let feed; try{ feed=JSON.parse(raw);}catch(e){ console.log('FAIL: feed is not valid JSON:',e.message); process.exit(1); }
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4270);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox']});
const wait=ms=>new Promise(r=>setTimeout(r,ms)); fs.mkdirSync(out,{recursive:true});
const pg=await b.newPage(); const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
await pg.setRequestInterception(true);
pg.on('request',req=>{ if(req.url().includes('/jobs/index.json')) return req.respond({status:200,contentType:'application/json',body:raw}); req.continue(); });

// what the file says
const file=feed.countries||[];
const fileJobs=(c)=>((c.jobs||[]).filter(j=>j&&j.title&&j.employer&&/^https?:\/\//i.test(String(j.url||''))).length);
const expected=file.map(c=>({code:c.code,name:c.name,n:fileJobs(c)}));
const expTotal=expected.reduce((n,c)=>n+c.n,0);

await pg.setViewport({width:1280,height:1000});
await pg.goto('http://localhost:4270/#/jobs',{waitUntil:'networkidle0'}); await wait(900);
const meta=await pg.evaluate(()=>document.querySelector('.jobs-meta')?.innerText.replace(/\n/g,' | '));
console.log('meta:',meta);
console.log('file says:',file.length,'countries,',expTotal,'usable vacancies,',(feed.countries||[]).filter(c=>(c.jobs||[]).length>0).length,'with jobs');
const seen=[];
await pg.evaluate(()=>document.querySelector('.jobs-group-toggle')?.click()); await wait(500);
const cards=await pg.evaluate(()=>[...document.querySelectorAll('.jobs-country')].map(e=>({name:e.querySelector('.jobs-country-name')?.innerText.split('\n')[0],n:e.querySelector('.jobs-country-count')?.innerText.trim()})));
const mism=[];
for(const c of expected){ const card=cards.find(k=>k.name===c.name); if(!card) mism.push(`${c.code} ${c.name}: missing from the country list`); else if(String(card.n)!==String(c.n)) mism.push(`${c.code} ${c.name}: page ${card.n} vs file ${c.n}`); }
console.log('countries rendered:',cards.length,'mismatches:',mism.length);
mism.slice(0,10).forEach(m=>console.log('  MISMATCH',m));

// open every country that has jobs and count the rows
let rowTotal=0, badLinks=0, opened=0;
for(const c of expected.filter(c=>c.n>0)){
  await pg.goto('http://localhost:4270/?r='+Date.now()+'#/jobs',{waitUntil:'networkidle0'}); await wait(300);
  await pg.evaluate((name)=>{document.querySelector('.jobs-group-toggle')?.click();},c.name); await wait(200);
  const ok=await pg.evaluate((name)=>{const el=[...document.querySelectorAll('.jobs-country')].find(e=>e.querySelector('.jobs-country-name')?.innerText.split('\n')[0]===name); el?.click(); return !!el;},c.name);
  if(!ok){ mism.push(`${c.code}: could not open`); continue; }
  await wait(400); opened++;
  const r=await pg.evaluate(()=>{const rows=[...document.querySelectorAll('.job')]; return {n:rows.length, links:rows.map(a=>({href:a.getAttribute('href'),t:a.getAttribute('target'),rel:a.getAttribute('rel')}))};});
  rowTotal+=r.n;
  r.links.forEach(l=>{ if(!/^https?:\/\//i.test(l.href||'')||l.t!=='_blank'||!/noopener/.test(l.rel||'')) badLinks++; });
  if(r.n!==c.n) mism.push(`${c.code} ${c.name}: rows ${r.n} vs file ${c.n}`);
  seen.push(`${c.code} ${c.n}`);
}
console.log('countries opened:',opened,'rows on screen:',rowTotal,'of',expTotal,'bad links:',badLinks);
console.log('per-country:',seen.join(', '));
console.log('page errors:',errs.length?errs:'none');
console.log(mism.length? 'RESULT: PROBLEMS FOUND' : 'RESULT: counts and links match the file');
mism.slice(0,20).forEach(m=>console.log('  ',m));
await pg.goto('http://localhost:4270/?r='+Date.now()+'#/jobs',{waitUntil:'networkidle0'}); await wait(600);
await pg.screenshot({path:out+'feed-1280.png'});
await pg.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); await wait(700);
await pg.screenshot({path:out+'feed-390.png'});
await b.close(); srv.close();
process.exit(mism.length?2:0);
