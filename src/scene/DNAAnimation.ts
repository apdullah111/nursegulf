import * as THREE from 'three';
import { PALETTE, TIMING } from './settings';
import { glassMaterial, bodyMaterial } from './materials';

export type DNAScene = { group: THREE.Group; update: (t: number) => void; dispose: () => void };

/** a real double helix: two backbones 180 degrees apart, base-pair rungs across them */
export function createDNA(opts: { radius: number; height: number; turns: number; segments: number; rungs: number }) {
  const { radius, height, turns, segments, rungs } = opts;
  const group = new THREE.Group();

  const helixPoint = (u: number, phase: number) => {
    const a = u * Math.PI * 2 * turns + phase;
    return new THREE.Vector3(Math.cos(a) * radius, (u - 0.5) * height, Math.sin(a) * radius);
  };
  const curve = (phase: number) =>
    new THREE.CatmullRomCurve3(Array.from({ length: segments + 1 }, (_, i) => helixPoint(i / segments, phase)));

  const backboneMat = bodyMaterial(PALETTE.teal, 0.85);
  const tubeGeoA = new THREE.TubeGeometry(curve(0), segments, radius * 0.11, 6, false);
  const tubeGeoB = new THREE.TubeGeometry(curve(Math.PI), segments, radius * 0.11, 6, false);
  group.add(new THREE.Mesh(tubeGeoA, backboneMat), new THREE.Mesh(tubeGeoB, backboneMat));

  const rungGeo = new THREE.CylinderGeometry(radius * 0.045, radius * 0.045, 1, 5);
  const rungMat = glassMaterial(PALETTE.blue, 0.5);
  const inst = new THREE.InstancedMesh(rungGeo, rungMat, rungs);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < rungs; i++) {
    const u = (i + 0.5) / rungs;
    const a = u * Math.PI * 2 * turns;
    const y = (u - 0.5) * height;
    const p1 = new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
    const p2 = new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const dir = p2.clone().sub(p1);
    q.setFromUnitVectors(up, dir.clone().normalize());
    m.compose(mid, q, new THREE.Vector3(1, dir.length(), 1));
    inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);

  return {
    group,
    update: (t: number) => {
      /* a helix spun about its own axis is rotationally symmetric, so the silhouette
         barely changes: the axial spin is joined by a slow sway and tilt that read as motion */
      /* uniform advance, no sine and no ping-pong: a rotation must never reverse or hold */
      group.rotation.y = (t / TIMING.rotate) * Math.PI * 2;
      group.rotation.z = 0.12;
      group.rotation.x = 0.06;
    },
    dispose: () => {
      tubeGeoA.dispose(); tubeGeoB.dispose(); rungGeo.dispose();
      backboneMat.dispose(); rungMat.dispose(); inst.dispose();
    },
  } as DNAScene;
}
