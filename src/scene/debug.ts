import * as THREE from 'three';
import { PALETTE } from './settings';
import { createFloatingObjects } from './FloatingMedicalObjects';
import { createDNA } from './DNAAnimation';
import { createECG } from './AnimatedECG';

const params = new URLSearchParams(location.search);
const kind = params.get('obj') || 'syringe';
const tParam = Number(params.get('t') || 0);

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setClearColor(0x0a1112, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
camera.position.set(0, 0, 6);

const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-4.5, 6.5, 7.5);
const fill = new THREE.DirectionalLight(PALETTE.blue, 0.75); fill.position.set(6.5, -1.5, 4.5);
const rim = new THREE.PointLight(PALETTE.teal, 22, 26, 2); rim.position.set(3, -4.5, -2.5);
scene.add(key, fill, rim, new THREE.AmbientLight(0x1b2b31, 1.0));

if (kind === 'dna') {
  const dna = createDNA({ radius: 0.8, height: 6.4, turns: 3.1, segments: 110, rungs: 26 });
  dna.group.rotation.z = 0.12;
  dna.update(tParam);
  scene.add(dna.group);
  camera.position.set(0, 0, 11);
} else if (kind === 'ecg') {
  const ecg = createECG({ width: 10, samples: 280, beats: 2.2 });
  ecg.update(tParam);
  scene.add(ecg.line);
  camera.position.set(0, 0, 8);
} else {
  const set = createFloatingObjects([kind]);
  set.place([new THREE.Vector3(0, 0, 0)]);
  set.update(2);
  set.group.children.forEach((c) => { c.scale.multiplyScalar(1.5); });
  scene.add(set.group);
}

const resize = () => {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.render(scene, camera);
};
resize();
window.addEventListener('resize', resize);
