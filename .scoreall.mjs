/* Scoring paths for the item types the other suites only render: mcq, sata (including the
 * plus/minus rule at both sides of its threshold), and case_study. Same method as .scoree2e:
 * answer through the interface, finish the attempt, read the score the app recorded.
 */
import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5182;
const B=`http://localhost:${PORT}/nursegulf/mock/`;
const dev=spawn('npx',['vite','--port',String(PORT),'--strictPort'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch(`http://localhost:${PORT}/nursegulf/mock/`);if(r.ok)break;}catch{}await sleep(500);}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const out=[]; const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);

const run=async(id,pick)=>{
  const p=await b.newPage(); await p.setViewport({width:1280,height:900});
  await p.setRequestInterception(true);
  p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
  await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
  await p.goto(B+'?item='+id,{waitUntil:'networkidle2'}); await sleep(1400);
  for(let i=0;i<40;i++){const ready=await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');return !!btn&&!btn.disabled;});if(ready)break;await sleep(250);}
  await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');btn?.click();});
  await sleep(1600);
  await p.evaluate((pick)=>{
    const sel=document.querySelector('.nc .iv-select');
    if(sel){ sel.value=String(pick[0]); sel.dispatchEvent(new Event('change',{bubbles:true})); return; }
    if(document.querySelector('.nc .iv-matrix')){
      document.querySelectorAll('.nc .iv-matrix tbody tr').forEach((tr,i)=>{
        const inputs=tr.querySelectorAll('.iv-cell input');
        if(inputs[pick[i]]) inputs[pick[i]].click();
      });
      return;
    }
    const rows=[...document.querySelectorAll('.nc-opt')];
    pick.forEach(i=>rows[i]&&rows[i].click());
  },pick);
  await sleep(400);
  await p.evaluate(()=>{document.querySelector('.nc-next')?.click();});
  await sleep(1200);
  await p.evaluate(()=>{const btn=[...document.querySelectorAll('button')].find(x=>/^(Submit|Finish|Yes)/i.test(x.textContent.trim()));if(btn)btn.click();});
  await sleep(1400);
  const r=await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('ng.store.v2')||'{}');const m=(s.mocks||[]).slice(-1)[0]||null;return m?{score:m.score,total:m.total}:null;});
  await p.close();
  return r;
};

const cases=[
  ['mcq answered correctly','nclex-0011',[0],1],
  ['mcq answered wrongly','nclex-0011',[1],0],
  ['sata all three correct','nclex-0501',[0,1,4],1],
  ['sata two of three, above the half mark','nclex-0501',[0,1],1],
  ['sata one right and two wrong, floored to zero','nclex-0501',[0,2,3],0],
  ['case_study screen answered correctly','nclex-0002',[1],1],
  ['case_study screen answered wrongly','nclex-0002',[0],0],
  ['matrix whose rows name the correct column','nclex-1328',[0,1,1,0],1],
];
for(const [label,id,pick,want] of cases){
  const r=await run(id,pick);
  ok(`${label} scores ${want} of 1`, r && r.score===want && r.total===1, JSON.stringify(r));
}
console.log(out.join('\n'));
const f=out.filter(x=>x.startsWith('FAIL')).length;
console.log(`\n${out.length-f}/${out.length} passed`);
await b.close(); try{dev.kill('SIGTERM');}catch{}
process.exit(f?1:0);
