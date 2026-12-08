/* Can every item in the bank be answered correctly at all?
 * Mirrors the app's own accessors (matrixColumns/matrixRows/bowtieBuckets) and isCorrect, builds
 * the answer the interface would produce for the correct choice, and asks whether that answer
 * scores. An item that cannot score correct is dead however good it looks.
 */
import fs from 'fs';
import path from 'path';
const idx=JSON.parse(fs.readFileSync('public/bank/index.json','utf8'));
const str=v=>String(v==null?'':v);
const arr=v=>Array.isArray(v)?v:[];
const matrixColumns=it=>{
  const c=it.interaction?.columns;
  if(Array.isArray(c)&&c.length) return c.map(x=>typeof x==='string'?x:str(x?.name??x?.label));
  const m=it.interaction?.matrix?.columns;
  if(Array.isArray(m)&&m.length) return m.map(x=>str(x?.name??x?.label??x));
  return ['Indicated','Not indicated'];
};
const matrixRows=it=>{
  const rows=it.interaction?.rows;
  const cols=matrixColumns(it);
  const columnOf=v=>{const n=Number(v);if(Number.isFinite(n))return n;
    const name=str(v).trim().toLowerCase();const at=name?cols.findIndex(c=>c.trim().toLowerCase()===name):-1;
    return at>=0?at:NaN;};
  if(Array.isArray(rows)&&rows.length) return rows.map((r,i)=>({correct:columnOf(r?.correct??r?.correct_column??r?.correct_index??r?.answer??it.interaction?.correct?.[i]??0)}));
  const corr=arr(it.interaction?.correct??it.interaction?.correct_indices).map(Number);
  return (it.options||[]).map((_,i)=>({correct:Number.isFinite(corr[i])?corr[i]:(i===it.correct_index?1:0)}));
};
const bowtieBuckets=it=>{
  const names=arr(it.interaction?.buckets), rows=arr(it.interaction?.rows);
  if(!names.length||!rows.length) return [];
  return names.map(b=>{const row=rows.find(r=>String(r.bucket)===String(b))||{};
    return {correct:arr(row.correct_indices).map(Number).filter(Number.isFinite)};});
};
const eq=(a,b)=>a.length===b.length&&[...a].sort().join(',')===[...b].sort().join(',');

function scoresAsCorrect(it){
  const t=it.item_type||'mcq'; const n=(it.options||[]).length;
  /* the app never reads raw JSON: normalizeItem folds correct_index into correctIndices, so an
     item that only carries correct_index is not a defect. Mirror that before judging it. */
  const ci=arr(it.correct_indices).map(Number).filter(x=>Number.isFinite(x)&&x>=0);
  const cix=Number(it.correct_index);
  if(Number.isFinite(cix)&&cix>=0&&!ci.includes(cix)) ci.unshift(cix);
  const okIdx=x=>Number.isInteger(x)&&x>=0&&x<n;
  switch(t){
    case 'matrix':{
      const cols=matrixColumns(it).length; const rows=matrixRows(it);
      if(!rows.length) return 'matrix with no rows';
      const bad=rows.findIndex(r=>!Number.isInteger(r.correct)||r.correct<0||r.correct>=cols);
      if(bad>=0) return `matrix row ${bad+1} points at column ${rows[bad].correct}, table has ${cols}`;
      return null;
    }
    case 'bowtie':{
      const bk=bowtieBuckets(it);
      if(!bk.length) return 'bowtie with no buckets or rows';
      const bad=bk.findIndex(b=>b.correct.length===0);
      if(bad>=0) return `bowtie bucket ${bad+1} has no correct chip`;
      const out=bk.flatMap(b=>b.correct).filter(x=>!okIdx(x));
      if(out.length) return `bowtie correct chip ${out[0]} outside ${n} options`;
      const wrongSize=bk.findIndex(b=>b.correct.length!==2);
      if(wrongSize>=0) return `bowtie bucket ${wrongSize+1} expects ${bk[wrongSize].correct.length} chips`;
      return null;
    }
    case 'sata':{
      if(!ci.length) return 'no correct indices';
      const out=ci.filter(x=>!okIdx(x));
      return out.length?`correct index ${out[0]} outside ${n} options`:null;
    }
    case 'highlight':{
      if(!ci.length) return 'no correct segments';
      const out=ci.filter(x=>!okIdx(x));
      return out.length?`correct segment ${out[0]} outside ${n} options`:null;
    }
    case 'cloze':{
      if(ci.length!==1) return `cloze carries ${ci.length} correct indices`;
      return okIdx(ci[0])?null:`correct index ${ci[0]} outside ${n} options`;
    }
    default:{
      if(!ci.length) return 'no correct indices';
      const out=ci.filter(x=>!okIdx(x));
      return out.length?`correct index ${out[0]} outside ${n} options`:null;
    }
  }
}

const tally={}, dead=[], noBlank=[];
for(const f of idx.files){ if(f==='_fixtures.json')continue;
  const j=JSON.parse(fs.readFileSync(path.join('public/bank',f),'utf8'));
  const items=Array.isArray(j)?j:(j.items||[]);
  for(const it of items){
    const t=it.item_type||'mcq'; tally[t]=(tally[t]||0)+1;
    const why=scoresAsCorrect(it);
    if(why) dead.push({id:it.id,track:it.track,t,why});
    if(t==='cloze' && !/_{2,}|\[\s*\]/.test(String(it.stem||''))) noBlank.push({id:it.id,track:it.track});
  }
}
console.log('items by type:',JSON.stringify(tally));
console.log('items that cannot be scored correct:',dead.length);
const byKey={}; dead.forEach(d=>{const k=`${d.track} | ${d.t} | ${d.why}`;byKey[k]=(byKey[k]||0)+1;});
Object.entries(byKey).sort((a,b)=>b[1]-a[1]).forEach(([k,v])=>console.log(String(v).padStart(4),k));
console.log('sample ids:',JSON.stringify(dead.slice(0,8).map(d=>d.id)));
console.log('cloze items with no blank marker in the stem:',noBlank.length,JSON.stringify(noBlank.slice(0,6).map(x=>x.id)));
