/* Does a next-gen item actually score, end to end, in the NCLEX driver?
 * Answer it correctly through the interface, finish the attempt, read the recorded score.
 * Then answer one of them wrongly as a control, so "scores" cannot mean "always right".
 */
import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT=5181;
const B=`http://localhost:${PORT}/nursegulf/mock/`;
const dev=spawn('npx',['vite','preview','--port',String(PORT),'--strictPort'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<60;i++){try{const r=await fetch(`http://localhost:${PORT}/nursegulf/mock/`);if(r.ok)break;}catch{}await sleep(500);}
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const out=[]; const ok=(n,c,d='')=>out.push(`${c?'PASS':'FAIL'} ${n}${d?' :: '+d:''}`);

const answerCorrectly=async(p,id)=>{
  const raw=await p.evaluate(async(id)=>{
    const idx=await (await fetch('/nursegulf/bank/index.json')).json();
    for(const f of idx.files||[]){ if(f==='_fixtures.json')continue;
      const j=await (await fetch('/nursegulf/bank/'+f)).json();
      const arr=Array.isArray(j)?j:(j.items||[]);
      const hit=arr.find(x=>x.id===id); if(hit) return hit;
    } return null;
  },id);
  const t=raw.item_type;
  if(t==='cloze'){
    await p.evaluate((ci)=>{const s=document.querySelector('.nc .iv-select');s.value=String(ci);s.dispatchEvent(new Event('change',{bubbles:true}));},raw.correct_indices[0]);
  } else if(t==='highlight'){
    await p.evaluate((opts)=>{
      const want=new Set(opts.map(s=>s.trim()));
      document.querySelectorAll('.nc .iv-hl-seg').forEach(el=>{ if(want.has(el.textContent.trim())) el.click(); });
    }, raw.correct_indices.map(i=>raw.options[i]));
  } else if(t==='matrix'){
    await p.evaluate((cols)=>{
      document.querySelectorAll('.nc .iv-matrix tbody tr').forEach((tr,i)=>{
        const inputs=tr.querySelectorAll('.iv-cell input');
        if(inputs[cols[i]]) inputs[cols[i]].click();
      });
    }, raw.interaction.rows.map(r=>r.correct_column));
  } else if(t==='bowtie'){
    await p.evaluate((ids)=>{
      const chips=[...document.querySelectorAll('.nc .bt-chip')];
      ids.forEach(i=>chips[i]&&chips[i].click());
    }, raw.correct_indices);
  }
  await sleep(500);
  return t;
};
const answerWrongly=async(p,id)=>{
  await p.evaluate(()=>{const els=[...document.querySelectorAll('.nc .iv-hl-seg')];els[els.length-1]?.click();});
  await sleep(400);
};
const finishAndScore=async(p)=>{
  await p.evaluate(()=>{document.querySelector('.nc-next')?.click();});
  await sleep(1200);
  // a submit confirmation may stand between Next and the result
  await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/^(Submit|Finish|Yes|Submit exam)/i.test(x.textContent.trim()));if(b)b.click();});
  await sleep(1500);
  return p.evaluate(()=>{
    const store=JSON.parse(localStorage.getItem('ng.store.v2')||'{}');
    const m=(store.mocks||[]).slice(-1)[0]||null;
    const txt=document.body.innerText.replace(/\n+/g,' | ').slice(0,300);
    return {mock:m, onResults:/Your result|Score|correct/i.test(txt), txt:txt.slice(0,160)};
  });
};

const CASES=[['cloze','nclex-0009'],['highlight','nclex-0746'],['matrix','nclex-0008'],['bowtie','nclex-0007']];
for(const [label,id] of CASES){
  const p=await b.newPage(); await p.setViewport({width:1280,height:900});
  await p.setRequestInterception(true);
  p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
  await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
  await p.goto(B+'?item='+id,{waitUntil:'networkidle2'}); await sleep(1400);
  for(let i=0;i<40;i++){const ready=await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');return !!btn&&!btn.disabled;});if(ready)break;await sleep(250);}
  await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');btn?.click();});
  await sleep(1600);
  const answered=await answerCorrectly(p,id);
  const r=await finishAndScore(p);
  ok(`${label}: a correct answer is recorded as correct`, r.mock && r.mock.score===1 && r.mock.total===1, JSON.stringify(r.mock));
  if(label==='highlight'){ ok('highlight: the score is not stuck at zero', r.mock && r.mock.score===1, JSON.stringify({score:r.mock&&r.mock.score})); }
  await p.close();
}
// control: a highlight answered wrongly must not score
{
  const p=await b.newPage(); await p.setViewport({width:1280,height:900});
  await p.setRequestInterception(true);
  p.on('request',r=>{ if(/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({status:200,contentType:'text/javascript',body:';'}); else r.continue(); });
  await p.evaluateOnNewDocument(()=>{localStorage.setItem('ng.store.v2',JSON.stringify({track:'nclex',answers:{},mocks:[],mistakes:{}}));localStorage.removeItem('ng.exam.v2');});
  await p.goto(B+'?item=nclex-0746',{waitUntil:'networkidle2'}); await sleep(1400);
  for(let i=0;i<40;i++){const ready=await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');return !!btn&&!btn.disabled;});if(ready)break;await sleep(250);}
  await p.evaluate(()=>{const c=[...document.querySelectorAll('.topic')].find(c=>/Full simulation/.test(c.innerText));const btn=c&&[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Start');btn?.click();});
  await sleep(1600);
  await answerWrongly(p,'nclex-0746');
  const r=await finishAndScore(p);
  ok('highlight control: a wrong answer scores zero', r.mock && r.mock.score===0 && r.mock.total===1, JSON.stringify(r.mock));
  await p.close();
}
console.log(out.join('\n'));
const f=out.filter(x=>x.startsWith('FAIL')).length;
console.log(`\n${out.length-f}/${out.length} passed`);
await b.close(); try{dev.kill('SIGTERM');}catch{}
process.exit(f?1:0);
