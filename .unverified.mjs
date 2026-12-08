import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
const pg=await b.newPage(); await pg.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
const sess={access_token:'synthetic-unverified-probe',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'synthetic',user:{id:'00000000-0000-4000-8000-000000000000',aud:'authenticated',role:'authenticated',email:'probe@example.invalid',email_confirmed_at:null,confirmed_at:null,phone:'',app_metadata:{},user_metadata:{full_name:'Probe'},created_at:new Date().toISOString()}};
await pg.evaluateOnNewDocument((s)=>{try{localStorage.setItem('nursegulf-auth',JSON.stringify(s));}catch(e){}},sess);
await pg.goto('https://apdullah111.github.io/nursegulf/practice/?cb='+Date.now(),{waitUntil:'networkidle2',timeout:60000});
await new Promise(r=>setTimeout(r,4000));
const s=await pg.evaluate(()=>({overlay:!!document.querySelector('.ng-overlay:not([hidden])'),chip:(document.querySelector('.ng-free')||{}).textContent||null,
  store:!!localStorage.getItem('nursegulf-auth'),q:(document.body.innerText.match(/Question\s*\d+\s*of\s*\d+/)||[''])[0],
  disabled:[...document.querySelectorAll('button')].filter(e=>e.disabled&&!/ng-/.test(e.className)).map(e=>e.textContent.trim().slice(0,20)).slice(0,4)}));
console.log('t=4s',JSON.stringify(s));
await pg.evaluate(()=>{const o=[...document.querySelectorAll('button,li,a')].filter(e=>e.offsetParent&&!/ng-/.test(e.className)&&e.textContent.trim().length>15&&e.closest('main'));if(o[0])o[0].click();});
await new Promise(r=>setTimeout(r,1500));
const s2=await pg.evaluate(()=>({overlay:!!document.querySelector('.ng-overlay:not([hidden])'),chip:(document.querySelector('.ng-free')||{}).textContent||null,q:(document.body.innerText.match(/Question\s*\d+\s*of\s*\d+/)||[''])[0]}));
console.log('after answering',JSON.stringify(s2));
await pg.screenshot({path:'/downloads/practice-unverified-synthetic-390.png'});
await b.close();
