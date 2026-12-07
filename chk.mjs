import fs from 'fs';
const src=fs.readFileSync('src/questions.ts','utf8');
const topics=[...src.matchAll(/\{ id: '([a-z]+)', name: [^\n]*?section: '([a-z-]+)' \}/g)].map(m=>[m[1],m[2]]);
const qs=[...src.matchAll(/topic: '([a-z]+)'/g)].map(m=>m[1]);
const sec=Object.fromEntries(topics);
const by={};qs.forEach(t=>{const s=sec[t]||'??';by[s]=(by[s]||0)+1});
console.log(topics.length,'topics',qs.length,'questions',by);
console.log('unknown topics', [...new Set(qs.filter(t=>!sec[t]))]);
