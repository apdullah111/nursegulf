import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const sess={access_token:'synthetic-unverified-probe',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'synthetic',user:{id:'00000000-0000-4000-8000-000000000000',aud:'authenticated',role:'authenticated',email:'probe@example.invalid',email_confirmed_at:null,confirmed_at:null,phone:'',app_metadata:{},user_metadata:{full_name:'Probe'},created_at:new Date().toISOString()}};
await pg.evaluateOnNewDocument((s)=>{try{localStorage.setItem('nursegulf-auth',JSON.stringify(s));}catch(e){}},sess);
await pg.goto('https://apdullah111.github.io/nursegulf/practice/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,4000));
const snap=()=>pg.evaluate(()=>({overlay:!!document.querySelector('.ng-overlay:not([hidden])'),q:(document.body.innerText.match(/Question\s*\d+\s*of\s*\d+/)||[''])[0],chip:(document.querySelector('.ng-free')||{}).textContent||null}));
// pick the first answer option inside main, then press the primary action
const picked=await pg.evaluate(()=>{const opts=[...document.querySelectorAll('main button, main li')].filter(e=>e.offsetParent&&!/ng-/.test(e.className)&&e.textContent.trim().length>18&&!/Choose an answer|Previous|Next|Skip/i.test(e.textContent));if(!opts.length)return null;opts[0].click();return opts[0].textContent.trim().slice(0,40);});
await new Promise(r=>setTimeout(r,800));
const act=await pg.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(e=>/^(Choose an answer|Check answer|Next|Continue)$/i.test(e.textContent.trim()));if(!b)return 'no action button';const t=b.textContent.trim();b.click();return t;});
await new Promise(r=>setTimeout(r,1600));
console.log('picked',JSON.stringify(picked),'| pressed',JSON.stringify(act),'| now',JSON.stringify(await snap()));
await pg.screenshot({path:'/downloads/practice-unverified-answered-390.png'});
await b.close();
