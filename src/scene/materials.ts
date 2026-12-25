import * as THREE from 'three';
import { PALETTE } from './settings';

/**
 * One material family for every object, so the set reads as one art direction:
 * a semi-gloss teal body, a pale glass highlight, and a soft emissive lift that
 * keeps objects legible on the dark background without a second light rig.
 */
export function bodyMaterial(color: number = PALETTE.teal, opacity = 0.96) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.35,
    roughness: 0.34,
    emissive: new THREE.Color(color).multiplyScalar(0.22),
    transparent: opacity < 1,
    opacity,
  });
}

export function glassMaterial(color: number = PALETTE.blue, opacity = 0.34) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.1,
    roughness: 0.18,
    emissive: new THREE.Color(PALETTE.teal).multiplyScalar(0.5),
    transparent: true,
    opacity,
  });
}

export function metalMaterial(color: number = PALETTE.blue, opacity = 0.8) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.75,
    roughness: 0.28,
    transparent: opacity < 1,
    opacity,
  });
}

export function lineMaterial(color: number = PALETTE.teal, opacity = 0.4) {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** a background layer reads better dimmed than recoloured: one call, same art direction */
export function dimGroup(group: THREE.Object3D, factor: number) {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const apply = (mm: THREE.Material & { opacity: number; transparent: boolean }) => {
      mm.transparent = true;
      mm.opacity = Math.min(1, mm.opacity * factor);
    };
    if (Array.isArray(mat)) mat.forEach((x) => apply(x as THREE.Material & { opacity: number; transparent: boolean }));
    else if (mat) apply(mat as THREE.Material & { opacity: number; transparent: boolean });
  });
}
