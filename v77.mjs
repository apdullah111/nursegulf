import puppeteer from 'puppeteer-core';
import fs from 'fs';
const out='/downloads/shots43/'; fs.mkdirSync(out,{recursive:true});
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome-stable',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=swiftshader']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const objs=process.argv.slice(2).length?process.argv.slice(2):['syringe','capsule','stethoscope','cross','dna','ecg'];
const pg=await b.newPage();
await pg.setViewport({width:760,height:760,deviceScaleFactor:1});
for (const o of objs){
  const [name,t]=(o.includes('@')?o.split('@'):[o,'0']);
  const errs=[]; pg.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
  await pg.goto(`http://localhost:5174/debug.html?obj=${name}&t=${t}`,{waitUntil:'networkidle0'});
  await wait(1200);
  await pg.screenshot({path:`${out}${name}${t!=='0'?'-t'+t:''}.png`});
  console.log(name,t,'errors',JSON.stringify(errs.slice(0,3)));
}
await b.close();
