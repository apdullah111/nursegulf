import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const PORT=4982;
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');let buf=fs.readFileSync(f);if(f.endsWith('ng-auth.js'))buf=Buffer.from(buf.toString('utf8').replace('var GATE_EVERY_ACTION = true;','var GATE_EVERY_ACTION = false;'));r.end(buf);return true}catch{return false}};if(send(path.join('dist',u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join('dist',u,'index.html')))return;if(send(path.join('dist','index.html')))return;r.statusCode=404;r.end('')}).listen(PORT);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage();
await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const click=async(sel)=>{const box=await pg.evaluate((s)=>{const e=typeof s==='string'?document.querySelector(s):null;if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};},sel); if(!box) throw new Error('no '+sel); await pg.mouse.click(box.x,box.y); };
const clickText=async(t)=>{const box=await pg.evaluate((t)=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};},t); if(!box) throw new Error('no button '+t); await pg.mouse.click(box.x,box.y); };
const lead=()=>pg.evaluate(()=>{const p=document.querySelector('.sim-mscroll .sim-lead'); return p? p.textContent.trim() : null;});

await pg.goto(`http://localhost:${PORT}/nursegulf/sim/`,{waitUntil:'load',timeout:60000});
await pg.waitForSelector('.sim-begin',{timeout:20000}); await wait(800);
await click('.sim-begin'); await wait(900);
await clickText('Debrief this run'); await wait(600);
console.log('SHORT', JSON.stringify(await lead()));
await pg.screenshot({path:'/tmp/debrief-short-360.png'});
await clickText('Back to the patient'); await wait(500);

await clickText('4×'); await wait(17000);
await clickText('Debrief this run'); await wait(600);
console.log('LONG', JSON.stringify(await lead()));
await pg.screenshot({path:'/tmp/debrief-long-360.png'});
await b.close(); srv.close();
