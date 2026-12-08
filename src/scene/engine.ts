import * as THREE from 'three';
import { PALETTE, TIMING, Density } from './settings';
import { createParticles } from './MedicalParticles';
import { createDNA } from './DNAAnimation';
import { createECG } from './AnimatedECG';
import { createFloatingObjects } from './FloatingMedicalObjects';
import { dimGroup } from './materials';
import { createAnatomyPiece, PieceKind } from './AnatomyPiece';
import { resolveMotion, type Tier } from './quality';

export type EngineOptions = { density: Density; tier: Tier; motion: boolean; quiet?: boolean; onSlow?: (next: Tier) => void };

export type Engine = {
  start: () => void;
  stop: () => void;
  renderStill: () => void;
  setPointer: (x: number, y: number) => void;
  setMotion: (on: boolean) => void;
  setAnatomy: (kind: PieceKind | null) => void;
  dispose: () => void;
};

const KINDS = ['stethoscope', 'syringe'];

/**
 * The scene: a double helix, a particle field with links, an ECG trace and a few
 * floating instruments. Everything sits inside one root so a single camera move
 * gives the whole layer its parallax.
 */
export function createEngine(canvas: HTMLCanvasElement, opts: EngineOptions): Engine {
  const { density, tier, onSlow, quiet = false } = opts;
  let motion = resolveMotion(opts.motion);
  console.info('[scene] init motion=' + motion + ' tier=' + tier + ' particles=' + density.particles);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: density.antialias,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, density.dpr));
  renderer.setClearAlpha(0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PALETTE.ink, 0.022);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  camera.position.set(0, 0, 10.5);

  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(-4.5, 6.5, 7.5);
  const fill = new THREE.DirectionalLight(PALETTE.blue, 0.75);
  fill.position.set(6.5, -1.5, 4.5);
  const rim = new THREE.PointLight(PALETTE.teal, 22, 26, 2);
  rim.position.set(3, -4.5, -2.5);
  scene.add(key, fill, rim, new THREE.AmbientLight(0x1b2b31, 1.0));

  const root = new THREE.Group();
  scene.add(root);

  let anatomy: ReturnType<typeof createAnatomyPiece> | null = null;
  let organKind: PieceKind | null = null;

  /* quiet: the landing draws its own helix in the hero, so this layer keeps only the dust field.
     No DNA, no instruments, no ECG, and no link lines - the constellation mesh reads as noise
     behind a headline that already has a particle helix behind it. */
  const particles = createParticles(density.particles, quiet ? 0 : density.links, new THREE.Vector3(8, 4.4, 3.2));
  particles.setPixelRatio(Math.min(window.devicePixelRatio || 1, density.dpr));
  const dna = quiet ? null : createDNA({ radius: 0.8, height: 6.4, turns: 3.1, segments: 110, rungs: density.rungs });
  const ecg = !quiet && density.ecg ? createECG({ width: 12.5, samples: 280, beats: 2.2 }) : null;
  const objects = quiet ? null : createFloatingObjects(KINDS.slice(0, density.objects));
  if (dna) dimGroup(dna.group, 0.52);
  if (objects) dimGroup(objects.group, 0.72);
  root.add(particles.group);
  if (dna) root.add(dna.group);
  if (objects) root.add(objects.group);
  if (ecg) root.add(ecg.line);

  /* a back light for the specimen only: it catches the silhouette edge */
  const organRim = new THREE.DirectionalLight(0xffd8c8, 2.6);
  organRim.position.set(-3.5, 4.5, -7);
  root.add(organRim);

  let px = 0, py = 0, tx = 0, ty = 0;

  const layout = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    const narrow = aspect < 0.95;
    const sx = narrow ? 0.5 : aspect < 1.4 ? 0.78 : 1;
    /* the specimen owns the right corner: the helix steps to the other side while one is mounted */
    if (dna) {
      dna.group.position.set((organKind ? -4.9 : 4.9) * sx, organKind ? 0.55 : 0.25, -1.8);
      dna.group.scale.setScalar(narrow ? 0.82 : 0.86);
      dna.group.rotation.z = 0.12;
    }
    if (ecg) {
      ecg.line.position.set(0, narrow ? -3.15 : -3.05, -1.2);
      ecg.line.scale.setScalar(narrow ? 0.8 : 1);
    }
    objects?.place([
      new THREE.Vector3(-4.7 * sx, 2.05, -1.1),
      new THREE.Vector3(3.9 * sx, -2.2, 0.5),
      new THREE.Vector3(-4.35 * sx, -2.35, 0.9),
      new THREE.Vector3(4.6 * sx, 2.4, -0.6),
    ]);
    if (anatomy) {
      /* narrow: the page opens with a band above the title, and the specimen sits in it */
      const size = narrow ? 1.15 : organKind === 'kidney' ? 1.85 : 2.15;
      anatomy.group.scale.setScalar(size);
      anatomy.group.position.set(narrow ? 0.85 : 4.55 * sx, narrow ? 3.2 : organKind === 'kidney' ? 2.6 : 2.45, -1.0);
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  layout();

  const onResize = () => layout();
  window.addEventListener('resize', onResize);

  let elapsed = 0;
  let last = 0;
  let raf = 0;
  let running = false;

  // frame-time probe: measured, not assumed, and it downgrades once
  let probeFrames = 0;
  let probeTotal = 0;
  let probed = false;

  let frames = 0;
  let draws = 0;
  /* live, not a snapshot: readable while the loop is stopped */
  const state = {
    get frames() { return frames; },
    get draws() { return draws; },
    get running() { return running; },
    get desiredMotion() { return motion; },
    tier,
    get pixelRatio() { return renderer.getPixelRatio(); },
  };
  (window as unknown as { __ngScene?: unknown }).__ngScene = state;
  const publish = () => { /* getters read live state; kept for call sites */ };

  const step = (now: number) => {
    frames++;
    if (!last) last = now;
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    elapsed += dt;

    if (!probed && probeFrames < 50) {
      probeFrames++;
      if (probeFrames > 4) probeTotal += dt * 1000;
      if (probeFrames === 50) {
        probed = true;
        const avg = probeTotal / 45;
        if (avg > 26 && tier < 2 && onSlow) onSlow((tier + 1) as Tier);
      }
    }

    px += (tx - px) * TIMING.parallaxEase;
    py += (ty - py) * TIMING.parallaxEase;
    camera.position.x = px * 0.9;
    camera.position.y = -py * 0.6;
    camera.lookAt(0, 0, 0);

    particles.update(elapsed);
    dna?.update(elapsed);
    objects?.update(elapsed);
    if (ecg) ecg.update(elapsed);
    anatomy?.update(elapsed);
    renderer.render(scene, camera);
    draws++;

  };

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    step(now);
  };

  const start = () => {
    if (running) return;
    console.info('[scene] start');
    running = true;
    last = 0;
    raf = requestAnimationFrame(loop);
    publish();
  };

  const stop = () => {
    if (running) console.info('[scene] stop');
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    publish();
  };

  const renderStill = () => {
    stop();
    elapsed = 0.001;
    particles.update(elapsed);
    dna?.update(elapsed);
    objects?.update(elapsed);
    if (ecg) ecg.update(elapsed);
    camera.position.set(0, 0, 10.5);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };

  /* one specimen at a time: the previous mesh and its GPU buffers go before the next arrives */
  const setAnatomy = (kind: PieceKind | null) => {
    if (anatomy) {
      root.remove(anatomy.group);
      anatomy.dispose();
      anatomy = null;
    }
    if (!kind) { organKind = null; layout(); renderStill(); return; }
    organKind = kind;
    anatomy = createAnatomyPiece(kind, 1, () => renderStill());
    console.info('[anatomy] mount ' + kind);
    root.add(anatomy.group);
    layout();
    renderStill();
    if (motion && !document.hidden) start();
  };

  const setPointer = (x: number, y: number) => {
    tx = Math.max(-1, Math.min(1, x));
    ty = Math.max(-1, Math.min(1, y));
  };

  /* desired state in, engine state out: the loop is re-armed on any transition back to on */
  const setMotion = (on?: boolean) => {
    motion = on === undefined ? true : Boolean(on);
    console.info('[scene] setMotion desired=' + motion + ' hidden=' + document.hidden);
    if (motion) { if (!document.hidden) start(); }
    else renderStill();
  };

  const dispose = () => {
    stop();
    window.removeEventListener('resize', onResize);
    particles.dispose();
    dna?.dispose();
    objects?.dispose();
    anatomy?.dispose();
    anatomy = null;
    ecg?.dispose();
    renderer.dispose();
  };

  if (motion) start();
  else renderStill();

  return { start, stop, renderStill, setPointer, setMotion, setAnatomy, dispose };
}
