import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage(); await p.setViewport({width:390,height:844});
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const jwt=[b64({alg:'HS256',typ:'JWT'}),b64({sub:'00000000-0000-4000-8000-000000000000',email:'probe@example.invalid',exp:now-3600,iat:now-7200,aud:'authenticated',role:'authenticated'}),'sig'].join('.');
const sess={access_token:jwt,refresh_token:'invalid-refresh-token',expires_at:now-3600,expires_in:3600,token_type:'bearer',user:{id:'00000000-0000-4000-8000-000000000000',email:'probe@example.invalid',aud:'authenticated',role:'authenticated',user_metadata:{}}};
const out={};
const open=()=>p.evaluate(()=>{const o=document.getElementById('ng-overlay');return {present:!!o,open:o?!o.hidden:null,title:(document.getElementById('ng-title')||{}).textContent||null,sub:((document.querySelector('.ng-sub')||{}).textContent||'').slice(0,60)}});
// A: waiting record present, dead session -> Start on the mock picker
await p.goto(B+'/mock/?cb=a',{waitUntil:'domcontentloaded',timeout:20000});
await p.evaluate((sess)=>{localStorage.setItem('nursegulf-auth',JSON.stringify(sess));localStorage.setItem('nursegulf-waiting',JSON.stringify({email:'probe@example.invalid',at:Date.now()}));},sess);
await p.reload({waitUntil:'domcontentloaded',timeout:20000}); await new Promise(r=>setTimeout(r,4500));
out.A_before=await open();
await p.evaluate(()=>{const b=[...document.querySelectorAll('.grid-t .topic button')][0];b&&b.click()});
await new Promise(r=>setTimeout(r,1200));
out.A_after=await open();
await p.screenshot({path:'/downloads/signup-waiting-390.png'});
// B: fresh visitor, no records -> Start on the mock picker
const p2=await b.newPage(); await p2.setViewport({width:390,height:844});
await p2.goto(B+'/mock/?cb=b',{waitUntil:'domcontentloaded',timeout:20000}); await new Promise(r=>setTimeout(r,3500));
await p2.evaluate(()=>{const b=[...document.querySelectorAll('.grid-t .topic button')][0];b&&b.click()});
await new Promise(r=>setTimeout(r,1000));
out.B_fresh=await p2.evaluate(()=>{const o=document.getElementById('ng-overlay');return {open:o?!o.hidden:null,title:(document.getElementById('ng-title')||{}).textContent||null}});
await p2.screenshot({path:'/downloads/signup-fresh-390.png'});
console.log(JSON.stringify(out,null,1));
await b.close();
