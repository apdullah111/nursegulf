import puppeteer from 'puppeteer-core';
import http from 'http'; import fs from 'fs'; import path from 'path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json'};
const srv=http.createServer((q,r)=>{let u=q.url.split('?')[0];let p=path.join('dist',u==='/'?'index.html':u);try{r.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync(p));}catch{r.statusCode=404;r.end('')}}).listen(4243);
const files=JSON.parse(fs.readFileSync('public/bank/index.json')).files;
const all=[]; for(const f of files){const d=JSON.parse(fs.readFileSync('public/bank/'+f));all.push(...(d.items||d));}
const gulf=all.filter(i=>i.track==='gulf'&&i.item_type==='mcq').slice(0,120);
const answers={}; gulf.forEach((it,k)=>{ answers[it.id]={ok:k%4!==0, at:Date.now()-k*60000}; });
const store={track:'gulf',answers,mocks:[{at:Date.now()-86400000,score:78,total:100,secs:7200,label:'Full simulation',track:'gulf'},{at:Date.now()-172800000,score:71,total:100,secs:7300,label:'Full simulation',track:'gulf'}]};
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--force-device-scale-factor=1','--hide-scrollbars']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pg=await b.newPage();
await pg.setViewport({width:1280,height:800,deviceScaleFactor:1});
await pg.goto('http://localhost:4243/#/home',{waitUntil:'networkidle0'});
await pg.evaluate((s)=>{localStorage.clear();localStorage.setItem('ng.store.v2',JSON.stringify(s));},store);
await pg.goto('http://localhost:4243/?r='+Date.now()+'#/home',{waitUntil:'networkidle0'}); await wait(1200);
const dir='/tmp/clip'; fs.rmSync(dir,{recursive:true,force:true}); fs.mkdirSync(dir,{recursive:true});
const cdp=await pg.createCDPSession();
let i=0;
cdp.on('Page.screencastFrame', async (f)=>{ fs.writeFileSync(path.join(dir,'f'+String(i++).padStart(5,'0')+'.jpg'), Buffer.from(f.data,'base64')); try{ await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}); }catch{} });
await cdp.send('Page.startScreencast',{format:'jpeg',quality:88,maxWidth:1280,maxHeight:800,everyNthFrame:1});
await wait(4200);                       // hero in motion
await pg.evaluate(()=>{const a=[...document.querySelectorAll('a,button')].find(x=>/Progress/.test(x.textContent)); a?.click();});
await wait(4200);                       // ring counts up on Progress
await cdp.send('Page.stopScreencast');
await wait(300);
console.log('frames', i);
await b.close(); srv.close();
