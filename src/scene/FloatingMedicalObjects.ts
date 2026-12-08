import * as THREE from 'three';
import { PALETTE, TIMING } from './settings';
import { bodyMaterial, glassMaterial, metalMaterial } from './materials';

export type FloatingSet = {
  group: THREE.Group;
  update: (t: number) => void;
  place: (slots: THREE.Vector3[]) => void;
  dispose: () => void;
};

type Builder = () => { group: THREE.Group; scale: number; spin: number };

/** a two-tone capsule, the simplest honest piece of medical equipment */
const capsule: Builder = () => {
  const g = new THREE.Group();
  const r = 0.34;
  const h = 0.66;
  const upper = bodyMaterial(PALETTE.teal, 0.95);
  const lower = glassMaterial(PALETTE.blue, 0.6);
  const midGeo = new THREE.CylinderGeometry(r, r, h, 24, 1, true);
  const capGeo = new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const top = new THREE.Mesh(midGeo, upper);
  top.position.y = h / 2;
  const bottom = new THREE.Mesh(midGeo, lower);
  bottom.position.y = -h / 2;
  const capTop = new THREE.Mesh(capGeo, upper);
  capTop.position.y = h;
  const capBottom = new THREE.Mesh(capGeo, lower);
  capBottom.position.y = -h;
  capBottom.rotation.x = Math.PI;
  g.add(top, bottom, capTop, capBottom);
  return { group: g, scale: 1, spin: 0.14 };
};

/** syringe: barrel, liquid, flange, plunger, hub and needle on one axis */
const syringe: Builder = () => {
  const g = new THREE.Group();
  const barrelMat = glassMaterial(PALETTE.blue, 0.3);
  const liquidMat = bodyMaterial(PALETTE.teal, 0.9);
  const steel = metalMaterial(PALETTE.blue, 0.85);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.5, 22, 1, true), barrelMat);
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 1.0, 20), liquidMat);
  liquid.position.y = -0.2;
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 22), steel);
  flange.position.y = 0.76;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.85, 12), steel);
  rod.position.y = 1.2;
  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20), steel);
  thumb.position.y = 1.62;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.045, 0.14, 14), steel);
  hub.position.y = -0.82;
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.006, 0.72, 8), steel);
  needle.position.y = -1.25;
  g.add(barrel, liquid, flange, rod, thumb, hub, needle);
  g.rotation.z = 0.5;
  return { group: g, scale: 0.62, spin: 0.1 };
};

/** stethoscope: two ear tubes into a Y connector, one tube looping to a chest piece */
const stethoscope: Builder = () => {
  const g = new THREE.Group();
  const tubeMat = bodyMaterial(PALETTE.teal, 0.95);
  const steel = metalMaterial(PALETTE.blue, 0.9);
  const rim = metalMaterial(PALETTE.blue, 0.75);

  for (const sign of [-1, 1]) {
    const earPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sign * 0.36, 1.08, 0.04),
      new THREE.Vector3(sign * 0.3, 0.92, 0.03),
      new THREE.Vector3(sign * 0.16, 0.78, 0.02),
      new THREE.Vector3(sign * 0.03, 0.7, 0.0),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(earPath, 24, 0.028, 8, false), steel));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), steel);
    tip.position.set(sign * 0.37, 1.1, 0.04);
    g.add(tip);
  }

  const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12), steel);
  yoke.position.set(0, 0.66, 0);
  g.add(yoke);

  const bodyPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.62, 0),
    new THREE.Vector3(0.02, 0.3, 0.03),
    new THREE.Vector3(-0.1, -0.2, 0.07),
    new THREE.Vector3(-0.02, -0.62, 0.09),
    new THREE.Vector3(0.28, -0.7, 0.08),
    new THREE.Vector3(0.48, -0.42, 0.05),
    new THREE.Vector3(0.46, -0.05, 0.02),
    new THREE.Vector3(0.42, 0.12, 0),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(bodyPath, 80, 0.048, 8, false), tubeMat));

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.075, 26), steel);
  chest.position.set(0.42, 0.2, 0);
  chest.rotation.x = Math.PI / 2;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.028, 8, 26), rim);
  edge.position.set(0.42, 0.2, 0);
  g.add(chest, edge);

  return { group: g, scale: 0.9, spin: 0.09 };
};

const BUILDERS: Record<string, Builder> = { capsule, syringe, stethoscope };

export function createFloatingObjects(kinds: string[]): FloatingSet {
  const group = new THREE.Group();
  const items = kinds
    .filter((k) => BUILDERS[k])
    .map((k, i) => {
      const built = BUILDERS[k]();
      const holder = new THREE.Group();
      holder.add(built.group);
      holder.scale.setScalar(built.scale);
      group.add(holder);
      return {
        kind: k,
        holder,
        inner: built.group,
        base: new THREE.Vector3(),
        baseScale: built.scale,
        phase: i * 1.9,
        drift: 0.1 + i * 0.045,
        spin: built.spin,
        floatAmp: 0.16 + (i % 3) * 0.05,
      };
    });

  const place = (slots: THREE.Vector3[]) => {
    items.forEach((it, i) => {
      const slot = slots[i % slots.length] || new THREE.Vector3();
      it.base.copy(slot);
      it.holder.position.copy(slot);
    });
  };

  const update = (t: number) => {
    for (const it of items) {
      /* a closed circular drift instead of a sine bob: no dead stop at either end of a cycle */
      const a = (t / TIMING.float) * Math.PI * 2 + it.phase;
      it.holder.position.y = it.base.y + Math.sin(a) * it.floatAmp;
      it.holder.position.x = it.base.x + Math.cos(a) * it.floatAmp * 0.55;
      it.inner.rotation.y = t * it.spin + it.phase;
      it.inner.rotation.x = Math.sin(t * 0.22 + it.phase) * 0.18;
      const enter = Math.min(1, Math.max(0, t / 0.8));
      it.holder.scale.setScalar(it.baseScale * (0.86 + 0.14 * enter));
    }
  };

  const dispose = () => {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, update, place, dispose };
}
