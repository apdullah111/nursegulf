import puppeteer from 'puppeteer-core';
const B='https://apdullah111.github.io/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const cdp=await pg.target().createCDPSession();
await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:400*1024/8,uploadThroughput:400*1024/8});
await pg.goto(B+'/jobs/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,1500));
const before=await pg.evaluate(()=>({nodes:document.getElementsByTagName('*').length,doc:document.documentElement.scrollHeight}));
const t0=Date.now();
const clicked=await pg.evaluate(()=>{const btn=[...document.querySelectorAll('button,a')].find(e=>/United States/.test(e.textContent));if(!btn)return null;btn.click();return btn.textContent.trim().slice(0,30);});
let first=null,nodes=null;
for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,250));
  const s=await pg.evaluate(()=>{const rows=document.querySelectorAll('li,tr,[class*=row],[class*=job]');const txt=document.body.innerText;return {nodes:document.getElementsByTagName('*').length,doc:document.documentElement.scrollHeight,chars:txt.length,hasRows:/Registered Nurse|Staff Nurse|Nurse/i.test(txt.slice(0,4000))};});
  if(s.hasRows&&!first){first=Date.now()-t0;nodes=s.nodes;}
  if(i===12&&!first){first=null;nodes=s.nodes;} }
const after=await pg.evaluate(()=>({nodes:document.getElementsByTagName('*').length,doc:document.documentElement.scrollHeight,chars:document.body.innerText.length}));
console.log('clicked',JSON.stringify(clicked),'| before',JSON.stringify(before),'| ms to first row',first,'| nodes at first row',nodes,'| after',JSON.stringify(after));
await pg.screenshot({path:'/downloads/jobs-us-390-after.png'});
await b.close();
