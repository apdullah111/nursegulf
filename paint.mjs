import { NodeIO } from '@gltf-transform/core';
const io = new NodeIO();
const doc = await io.read('/downloads/heart-bodyparts3d-f58a5853.glb');
const root = doc.getRoot();

const s2l=(c)=>c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);
const rgb=(hex)=>[s2l(((hex>>16)&255)/255),s2l(((hex>>8)&255)/255),s2l((hex&255)/255),1];
const RED = rgb(0xbb5a63);   // arteries
const BLUE = rgb(0x3f6ea8);   // pulmonary artery
const PURPLE = rgb(0x5a4a8c);   // veins
const MUSCLE = rgb(0x7d1d24);   // myocardium
const ATRIUM = rgb(0xa8444c);
const VALVE = rgb(0xd8c9b2);

const group = (n) => {
  if (/valve/.test(n)) return 'valve';
  if (/^pulmonary-trunk|pulmonary-artery/.test(n)) return 'pulmonary';
  if (/vena-cava|pulmonary-vein|coronary-sinus|cardiac-vein/.test(n)) return 'vein';
  if (/aorta|aortic|coronary-artery|anterior-descending|circumflex/.test(n)) return 'artery';
  if (/atrium/.test(n)) return 'atrium';
  return 'muscle';
};
const colorOf = { artery: RED, pulmonary: BLUE, vein: PURPLE, muscle: MUSCLE, atrium: ATRIUM, valve: VALVE };
const rough = { artery: 0.42, pulmonary: 0.44, vein: 0.46, muscle: 0.55, atrium: 0.55, valve: 0.5 };
const metal = { artery: 0.12, pulmonary: 0.12, vein: 0.12, muscle: 0.06, atrium: 0.06, valve: 0.02 };

const mats = {};
for (const g of Object.keys(colorOf)) {
  const m = doc.createMaterial(g)
    .setBaseColorFactor(colorOf[g])
    .setRoughnessFactor(rough[g])
    .setMetallicFactor(metal[g])
    .setDoubleSided(true);
  mats[g] = m;
}

// core bbox from myocardium structures
const core = { min: [1e9,1e9,1e9], max: [-1e9,-1e9,-1e9] };
const meshes = root.listMeshes();
for (const m of meshes) {
  const g = group(m.getName());
  if (g !== 'muscle') continue;
  for (const p of m.listPrimitives()) {
    const a = p.getAttribute('POSITION');
    const n = a.getCount();
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const v = a.getElement(i, []);
      }
    }
  }
}
// simpler: read whole arrays
const tmp = [0,0,0];
for (const m of meshes) {
  if (group(m.getName()) !== 'muscle') continue;
  for (const p of m.listPrimitives()) {
    const a = p.getAttribute('POSITION');
    for (let i = 0; i < a.getCount(); i++) {
      a.getElement(i, tmp);
      for (let k = 0; k < 3; k++) {
        if (tmp[k] < core.min[k]) core.min[k] = tmp[k];
        if (tmp[k] > core.max[k]) core.max[k] = tmp[k];
      }
    }
  }
}
const size = [core.max[0]-core.min[0], core.max[1]-core.min[1], core.max[2]-core.min[2]];
const MARGIN = parseFloat(process.env.MARGIN || "0.10"); // of the core's largest dimension
const pad = Math.max(...size) * MARGIN;
const lo = core.min.map(v => v - pad);
const hi = core.max.map(v => v + pad);
console.log('core size', size.map(v=>+v.toFixed(3)), 'pad', +pad.toFixed(3));

let clamped = 0, total = 0;
for (const m of meshes) {
  const g = group(m.getName());
  for (const p of m.listPrimitives()) {
    p.setMaterial(mats[g]);
    if (g === 'muscle' || g === 'valve' || g === 'atrium') continue;
    const a = p.getAttribute('POSITION');
    for (let i = 0; i < a.getCount(); i++) {
      a.getElement(i, tmp);
      let hit = false;
      for (let k = 0; k < 3; k++) {
        if (tmp[k] < lo[k]) { tmp[k] = lo[k]; hit = true; }
        else if (tmp[k] > hi[k]) { tmp[k] = hi[k]; hit = true; }
      }
      if (hit) { a.setElement(i, tmp); clamped++; }
      total++;
    }
  }
}
console.log('clamped', clamped, 'of', total, 'vessel verts');
await io.write('/tmp/hb/painted.glb', doc);
console.log('wrote /tmp/hb/painted.glb');
