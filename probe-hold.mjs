import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR=process.argv[2]||'dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const buf=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(buf);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4933);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4933/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(1300);
await (await pg.$('.sim-cabtab')).tap(); await wait(400);
const tapText=async(sel,text)=>{const h=await pg.evaluateHandle((s,t)=>[...document.querySelectorAll(s)].find(b=>b.textContent.trim().startsWith(t)),sel,text);const el=h.asElement();if(!el)return false;await el.tap();await wait(400);return true;};
await tapText('.sim-cats button','Lines and access'); await tapText('.sim-items .sim-item','Peripheral cannula');
const cg=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-items .sim-item')].find(x=>x.textContent.includes('Peripheral cannula')).querySelector('.sim-grip'));
const cb=await cg.asElement().boundingBox();
await pg.touchscreen.touchStart(cb.x+cb.width/2,cb.y+cb.height/2); await wait(200);
const z=await pg.evaluate(()=>{const d=document.querySelector('[data-drop="hand"]');const r=d.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}});
for(let i=1;i<=6;i++){await pg.touchscreen.touchMove(cb.x+cb.width/2+(z.x-(cb.x+cb.width/2))*i/6, cb.y+cb.height/2+(z.y-(cb.y+cb.height/2))*i/6);await wait(40);}
await pg.touchscreen.touchEnd(); await wait(600);
await tapText('.sim-cats button','Fluids'); await tapText('.sim-items .sim-item','Balanced crystalloid');
const bg=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-items .sim-item')].find(x=>x.textContent.includes('Balanced crystalloid')).querySelector('.sim-grip'));
const bb=await bg.asElement().boundingBox();
await pg.touchscreen.touchStart(bb.x+bb.width/2,bb.y+bb.height/2); await wait(200);
const z2=await pg.evaluate(()=>{const d=document.querySelector('[data-drop="hook"]');const r=d.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}});
for(let i=1;i<=6;i++){await pg.touchscreen.touchMove(bb.x+bb.width/2+(z2.x-(bb.x+bb.width/2))*i/6, bb.y+bb.height/2+(z2.y-(bb.y+bb.height/2))*i/6);await wait(40);}
await pg.touchscreen.touchEnd(); await wait(600);
await tapText('.sim-cats button','Sedation'); await tapText('.sim-items .sim-item','Propofol');
const pgr=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-items .sim-item')].find(x=>x.textContent.includes('Propofol')).querySelector('.sim-grip'));
const pb=await pgr.asElement().boundingBox();
await pg.touchscreen.touchStart(pb.x+pb.width/2,pb.y+pb.height/2); await wait(200);
const z3=await pg.evaluate(()=>{const d=document.querySelector('[data-drop="pumpA"]');const r=d.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}});
for(let i=1;i<=6;i++){await pg.touchscreen.touchMove(pb.x+pb.width/2+(z3.x-(pb.x+pb.width/2))*i/6, pb.y+pb.height/2+(z3.y-(pb.y+pb.height/2))*i/6);await wait(40);}
await pg.touchscreen.touchEnd(); await wait(700);
console.log('LOADED', JSON.stringify(await pg.evaluate(()=>document.querySelector('.sim-pump')?.textContent?.trim().slice(0,60))));
/* start it, then push the rate inside the five minutes */
const startBtn=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-pump .sim-pump-go')][0]); await startBtn.asElement().tap(); await wait(500);
const plus=await pg.evaluateHandle(()=>document.querySelector('[aria-label="Increase rate, channel A"]')); await plus.asElement().tap(); await wait(600);
const hold=await pg.evaluate(()=>{const h=document.querySelector('.sim-pump-hold'); return h?{text:h.textContent.replace(/\s+/g,' ').trim(), h:Math.round(h.getBoundingClientRect().height)}:null;});
console.log('HOLD', JSON.stringify(hold));
await pg.screenshot({path:'/tmp/pump-hold-360.png'});
const anyway=await pg.evaluateHandle(()=>[...document.querySelectorAll('.sim-pump-hold-b button')].find(b=>/anyway/.test(b.textContent)));
if(anyway.asElement()){ await anyway.asElement().tap(); await wait(600); }
console.log('AFTER ANYWAY', JSON.stringify(await pg.evaluate(()=>({rate:document.querySelector('.sim-pump-rate span')?.textContent, hold:!!document.querySelector('.sim-pump-hold'), log:[...document.querySelectorAll('.sim-log .l')].map(x=>x.textContent.trim()).slice(-2)}))));
await b.close(); srv.close();
