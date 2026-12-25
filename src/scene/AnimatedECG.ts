import * as THREE from 'three';
import { PALETTE, TIMING } from './settings';
import { lineMaterial } from './materials';

export type ECGScene = { line: THREE.Line; update: (t: number) => void; dispose: () => void };

const gauss = (x: number, centre: number, width: number, amp: number) =>
  amp * Math.exp(-((x - centre) * (x - centre)) / (2 * width * width));

/**
 * One cardiac cycle as it actually looks on a trace: P wave, QRS complex with a
 * tall R and a small S, then the T wave, on a flat baseline between beats.
 * Scrolling the sample window gives the moving-paper effect.
 */
export function ecgAt(phase: number) {
  const x = ((phase % 1) + 1) % 1;
  let v = 0;
  v += gauss(x, 0.18, 0.028, 0.13);
  v += gauss(x, 0.335, 0.009, -0.12);
  v += gauss(x, 0.365, 0.012, 1.0);
  v += gauss(x, 0.4, 0.011, -0.26);
  v += gauss(x, 0.6, 0.055, 0.3);
  return v;
}

export function createECG(opts: { width: number; samples: number; beats: number }) {
  const { width, samples, beats } = opts;
  const pos = new Float32Array(samples * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = lineMaterial(PALETTE.tealBright, 0.62);
  const line = new THREE.Line(geo, mat);

  const update = (t: number) => {
    const scroll = t * TIMING.ecgScroll;
    for (let i = 0; i < samples; i++) {
      const u = i / (samples - 1);
      const phase = u * beats + scroll;
      pos[i * 3] = (u - 0.5) * width;
      pos[i * 3 + 1] = ecgAt(phase) * 0.95;
      pos[i * 3 + 2] = 0;
    }
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  };

  return { line, update, dispose: () => { geo.dispose(); mat.dispose(); } } as ECGScene;
}
