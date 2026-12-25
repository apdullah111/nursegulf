import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const DIR='dist';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0].replace(/^\/nursegulf/,'')||'/';const send=(f)=>{try{const b=fs.readFileSync(f);r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');r.end(b);return true}catch{return false}};if(send(path.join(DIR,u==='/'?'index.html':u)))return;if(u.endsWith('/')&&send(path.join(DIR,u,'index.html')))return;if(send(path.join(DIR,'index.html')))return;r.statusCode=404;r.end('')}).listen(4925);
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pg=await b.newPage(); await pg.setViewport({width:360,height:800,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await pg.goto('http://127.0.0.1:4925/nursegulf/sim/',{waitUntil:'load'});
await pg.waitForSelector('.sim-begin'); await (await pg.$('.sim-begin')).tap(); await wait(900);
await pg.evaluate(()=>{const t=[...document.querySelectorAll('.sim-cats button')].find(b=>/vasopressors/i.test(b.textContent)); t.click()});
await wait(500);
const step = async (label) => console.log(label, JSON.stringify(await pg.evaluate(()=>({
  cabOpen: !!document.querySelector('.sim-shelf.open'),
  pump: !!document.querySelector('.sim-pump'),
  pumpGo: !!document.querySelector('.sim-pump-go'),
  pumpName: document.querySelector('.sim-pump-name')?.textContent,
  cells: document.querySelectorAll('.sim-cell').length }))));
await (await pg.$('.sim-cabtab')).tap(); await wait(700);
await step('after open');
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/noradrenaline/i.test(x.textContent)); c.querySelector('.sim-give').click()});
await wait(500);
await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sim-cell')].find(x=>/noradrenaline/i.test(x.textContent)); const d=c.querySelector('.sim-dest'); if(d) d.click()});
await wait(600);
await step('after give');
await (await pg.$('.sim-cabtab')).tap(); await wait(800);
await step('after close');
await b.close(); srv.close();
