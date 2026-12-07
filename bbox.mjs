import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read('/tmp/hb/painted.glb');
const r = doc.getRoot();
const bb=(a)=>{const t=[0,0,0],mn=[9,9,9],mx=[-9,-9,-9];for(let i=0;i<a.getCount();i++){a.getElement(i,t);for(let k=0;k<3;k++){if(t[k]<mn[k])mn[k]=t[k];if(t[k]>mx[k])mx[k]=t[k];}}return [mn.map(v=>+v.toFixed(3)),mx.map(v=>+v.toFixed(3))];};
for(const m of r.listMeshes()){
  const p=m.listPrimitives()[0];
  console.log(m.getName().padEnd(34), JSON.stringify(bb(p.getAttribute('POSITION'))));
}
