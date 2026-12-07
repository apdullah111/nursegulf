import * as THREE from 'three';
import { PALETTE } from './settings';

export type ParticleField = {
  group: THREE.Group;
  update: (t: number) => void;
  setPixelRatio: (dpr: number) => void;
  dispose: () => void;
};

/**
 * Soft glowing points with very thin connecting lines between neighbours.
 * The pairs are chosen once from the starting layout and then just follow their
 * endpoints, so the per-frame cost is a few hundred float writes, not an O(n^2) sweep.
 */
export function createParticles(count: number, linkCount: number, bounds: THREE.Vector3): ParticleField {
  const base = new Float32Array(count * 3);
  const pos = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = (Math.random() * 2 - 1) * bounds.x;
    const y = (Math.random() * 2 - 1) * bounds.y;
    const z = (Math.random() * 2 - 1) * bounds.z;
    base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    sizes[i] = 0.5 + Math.random() * 1.7;
    speed[i] = 0.05 + Math.random() * 0.13;
    phase[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(PALETTE.tealBright) },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      attribute float aSize;
      uniform float uPixelRatio;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (26.0 / max(0.001, -mv.z));
        vFade = clamp(1.0 - (-mv.z - 3.0) / 15.0, 0.18, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r = length(d);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(uColor, a * 0.72 * vFade);
      }`,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const pairA: number[] = [];
  const pairB: number[] = [];
  if (linkCount > 0 && count > 1) {
    let guard = 0;
    while (pairA.length < linkCount && guard < linkCount * 40) {
      guard++;
      const a = Math.floor(Math.random() * count);
      const b = Math.floor(Math.random() * count);
      if (a === b) continue;
      const dx = base[a * 3] - base[b * 3];
      const dy = base[a * 3 + 1] - base[b * 3 + 1];
      const dz = base[a * 3 + 2] - base[b * 3 + 2];
      if (Math.hypot(dx, dy, dz) > 6.5) continue;
      pairA.push(a); pairB.push(b);
    }
  }

  const linkPos = new Float32Array(pairA.length * 6);
  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute('position', new THREE.BufferAttribute(linkPos, 3));
  const linkMat = new THREE.LineBasicMaterial({
    color: PALETTE.tealBright,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const links = new THREE.LineSegments(linkGeo, linkMat);
  links.frustumCulled = false;

  const group = new THREE.Group();
  group.add(points, links);

  const update = (t: number) => {
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      pos[i3] = base[i3] + Math.sin(t * speed[i] + phase[i]) * 0.9;
      pos[i3 + 1] = base[i3 + 1] + Math.cos(t * speed[i] * 0.8 + phase[i]) * 0.7;
      pos[i3 + 2] = base[i3 + 2] + Math.sin(t * speed[i] * 0.6 + phase[i] * 1.3) * 0.5;
    }
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    for (let k = 0; k < pairA.length; k++) {
      const a = pairA[k] * 3;
      const b = pairB[k] * 3;
      linkPos[k * 6] = pos[a]; linkPos[k * 6 + 1] = pos[a + 1]; linkPos[k * 6 + 2] = pos[a + 2];
      linkPos[k * 6 + 3] = pos[b]; linkPos[k * 6 + 4] = pos[b + 1]; linkPos[k * 6 + 5] = pos[b + 2];
    }
    if (pairA.length) (linkGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  };

  const dispose = () => {
    geo.dispose(); mat.dispose(); linkGeo.dispose(); linkMat.dispose();
  };

  return { group, update, setPixelRatio: (dpr: number) => { mat.uniforms.uPixelRatio.value = dpr; }, dispose };
}
