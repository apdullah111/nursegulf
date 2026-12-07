import { NodeIO } from '@gltf-transform/core';
const io=new NodeIO(); const doc=await io.read('/tmp/hb/painted.glb');
const m=doc.getRoot().listMeshes().find(x=>x.getName()==='superior-vena-cava');
const a=m.listPrimitives()[0].getAttribute('POSITION');
const t=[0,0,0]; let before=0;
for(let i=0;i<a.getCount();i++){a.getElement(i,t); if(t[1]>0.047){t[1]=0.047; a.setElement(i,t); before++;}}
const t2=[0,0,0]; let maxY=-9;
for(let i=0;i<a.getCount();i++){a.getElement(i,t2); if(t2[1]>maxY)maxY=t2[1];}
console.log('clamped',before,'maxY after',maxY.toFixed(3));
