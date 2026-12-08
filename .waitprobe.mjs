import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const jwt=[b64({alg:'HS256',typ:'JWT'}),b64({sub:'00000000-0000-4000-8000-000000000000',email:'probe@example.invalid',exp:now-3600,iat:now-7200,aud:'authenticated',role:'authenticated'}),'sig'].join('.');
const sess={access_token:jwt,refresh_token:'invalid-refresh-token',expires_at:now-3600,expires_in:3600,token_type:'bearer',user:{id:'00000000-0000-4000-8000-000000000000',email:'probe@example.invalid',aud:'authenticated',role:'authenticated',user_metadata:{}}};
const out={};
const p=await b.newPage(); await p.setViewport({width:390,height:844});
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)));

// 1. waiting record + dead session: the person who signed up and came back
await p.goto(B+'/practice/?cb=w1',{waitUntil:'domcontentloaded'});
await p.evaluate((sess)=>{localStorage.setItem('nursegulf-auth',JSON.stringify(sess));localStorage.setItem('nursegulf-waiting',JSON.stringify({email:'probe@example.invalid',at:Date.now()}));},sess);
await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,4000));
out.waiting={badge:(await p.evaluate(()=>(document.querySelector('[data-free-slot] .ng-free')||{}).textContent||null)), stored:await p.evaluate(()=>!!localStorage.getItem('nursegulf-auth'))};
const clicked=await p.evaluate(()=>{const g=document.querySelector('[data-gate]');if(g){g.click();return 'gate'}const bb=document.querySelector('[data-free-slot] .ng-free');if(bb){bb.click();return 'badge'}return null});
await new Promise(r=>setTimeout(r,1200));
out.waiting.dialog=await p.evaluate(()=>({title:(document.getElementById('ng-title')||{}).textContent||null,sub:((document.querySelector('.ng-sub')||{}).textContent||'').slice(0,70)}));
out.waiting.clicked=clicked;
await p.screenshot({path:'/downloads/probe-waiting-code-390.png'});

// 2. fresh visitor: must still get the signup form
const p2=await b.newPage(); await p2.setViewport({width:390,height:844});
await p2.goto(B+'/practice/?cb=w2',{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2500));
await p2.evaluate(()=>{const g=document.querySelector('[data-gate]');if(g)g.click()});
await new Promise(r=>setTimeout(r,1200));
out.fresh=await p2.evaluate(()=>({title:(document.getElementById('ng-title')||{}).textContent||null, tabs:document.querySelectorAll('.ng-tab').length}));
await p2.screenshot({path:'/downloads/probe-fresh-signup-390.png'});
out.errs=errs.slice(0,3);
console.log(JSON.stringify(out,null,1)); await b.close();
