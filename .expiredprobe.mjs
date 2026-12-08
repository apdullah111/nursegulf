import puppeteer from 'puppeteer-core';
const B='http://127.0.0.1:8811/nursegulf';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const p=await b.newPage(); await p.setViewport({width:390,height:844});
const logs=[]; p.on('console',m=>logs.push(m.text().slice(0,110)));
// a syntactically valid JWT whose exp is in the past, and a refresh token the server will reject
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const jwt=[b64({alg:'HS256',typ:'JWT'}),b64({sub:'00000000-0000-4000-8000-000000000000',email:'probe@example.invalid',exp:now-3600,iat:now-7200,aud:'authenticated',role:'authenticated'}),'sig'].join('.');
await p.goto(B+'/practice/?cb=probe',{waitUntil:'domcontentloaded'});
await p.evaluate((jwt,now)=>{
  localStorage.setItem('nursegulf-auth', JSON.stringify({access_token:jwt,refresh_token:'invalid-refresh-token',expires_at:now-3600,expires_in:3600,token_type:'bearer',user:{id:'00000000-0000-4000-8000-000000000000',email:'probe@example.invalid',aud:'authenticated',role:'authenticated',user_metadata:{}}}));
},jwt,now);
await p.reload({waitUntil:'networkidle2'});
await new Promise(r=>setTimeout(r,4000));
const out={};
out.before=await p.evaluate(()=>({badge:(document.querySelector('[data-free-slot] .ng-free')||{}).textContent||null, chip:(document.querySelector('.ng-auth-user')||{}).textContent||null, stored:!!localStorage.getItem('nursegulf-auth')}));
// click a gated control in the practice page (Check answer is data-gate, but needs an answer; use the badge first)
const clicked=await p.evaluate(()=>{const btn=document.querySelector('[data-free-slot] .ng-free');if(btn){btn.click();return 'badge'}const g=document.querySelector('[data-gate]');if(g){g.click();return 'gate'}return null});
await new Promise(r=>setTimeout(r,1200));
out.dialog=await p.evaluate(()=>({open:!document.getElementById('ng-overlay')?.hidden, title:(document.getElementById('ng-title')||{}).textContent||null, sub:((document.querySelector('.ng-sub')||{}).textContent||'').slice(0,90)}));
out.clicked=clicked; out.logs=logs.filter(t=>/ng-auth|profile|session/i.test(t)).slice(0,6);
await p.screenshot({path:'/downloads/probe-expired-session-390.png'});
console.log(JSON.stringify(out,null,1)); await b.close();
