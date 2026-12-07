import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PALETTE, TIMING, ANATOMY } from './scene/settings';
import { webglAvailable, detectTier, prefersReducedMotion } from './scene/quality';
import { acquireFrameBudget, releaseFrameBudget } from './scene/renderBudget';

/**
 * Anatomical hero heart: the Human Reference Atlas "Heart, Male" derivative,
 * recoloured from the page tokens. Ventricular parts contract about the
 * published base plane along the published long axis, so the base stays put
 * and the apex travels toward it - the movement a real systole makes.
 */

type Rig = {
  lvBase: THREE.Vector3;
  lvAxis: THREE.Vector3;
  atria: { obj: THREE.Object3D; base: THREE.Vector3 }[];
};

const CM = 0.01;

function paletteMaterial(name: string, dim: number) {
  const make = (hex: number, rough: number, metal: number, em: number) =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex).multiplyScalar(dim),
      roughness: rough,
      metalness: metal,
      emissive: new THREE.Color(hex).multiplyScalar(em),
      transparent: false,
      side: THREE.DoubleSide,
    });

  if (name.includes('valve')) return make(ANATOMY.valve, 0.5, 0.02, 0.04);
  if (name.includes('pulmonary_artery') || name.includes('pulmonary_trunk')) return make(ANATOMY.pulmonaryArtery, 0.46, 0.1, 0.05);
  if (name.includes('vein') || name.includes('cava')) return make(ANATOMY.vein, 0.48, 0.1, 0.05);
  if (name.includes('vessel')) return make(ANATOMY.artery, 0.44, 0.1, 0.05);
  if (name.includes('atrium')) return make(ANATOMY.atrium, 0.56, 0.06, 0.04);
  return make(ANATOMY.myocardium, 0.58, 0.06, 0.04);
}

function pivotFor(obj: THREE.Object3D, base: THREE.Vector3, axis: THREE.Vector3) {
  const parent = obj.parent;
  if (!parent) return null;
  const pivot = new THREE.Group();
  pivot.position.copy(base);
  pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  const inner = new THREE.Group();
  inner.position.copy(base).negate();
  parent.add(pivot);
  pivot.add(inner);
  inner.add(obj);
  return pivot;
}

/* how far the hero turns either side of its opening angle, and how slowly */
const SWAY = 0.42;
/* the opening yaw that shows the anterior surface, not the cut face */
const SWAY_CENTRE = 2.7;
const SWAY_PERIOD = 26;

export function Heart3D({ onReady }: { onReady?: () => void }) {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el || !webglAvailable()) return;

    const tier = detectTier();
    const still = prefersReducedMotion();
    let disposed = false;
    let raf = 0;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: tier === 0, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier === 0 ? 2 : 1.5));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 12);

    scene.add(new THREE.AmbientLight(PALETTE.navy, 2.4));
    const key = new THREE.DirectionalLight(0xfff2ee, 2.0);
    key.position.set(0.22, 0.34, 0.42);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.6);
    fill.position.set(-0.4, 0.1, 0.3);
    scene.add(fill);
    // a low front fill so the recesses read as anatomy rather than holes
    const front = new THREE.DirectionalLight(0xffe9e2, 0.5);
    front.position.set(0.1, -0.2, 0.6);
    scene.add(front);
    const rim = new THREE.PointLight(PALETTE.teal, 0.9, 1.6, 2);
    rim.position.set(-0.5, 0.35, -0.5);
    scene.add(rim);

    const root = new THREE.Group();
    scene.add(root);

    const state = {
      ready: false,
      frames: 0,
      contract: 0,
      draws: 0,
      tris: 0,
      motion: !still,
      dim: 1,
      yaw: null as number | null,
      forceContract: null as number | null,
    };
    (window as any).__ngHeart = state;

    let ventricles: { pivot: THREE.Group; lv: boolean }[] = [];
    let atria: Rig['atria'] = [];
    let radius = 0.12;

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const dist = (radius / Math.tan((camera.fov * Math.PI) / 360)) * 0.63;
      camera.position.set(0, 0, dist);
      camera.updateProjectionMatrix();
    };

    const loader = new GLTFLoader();
    loader.load(
      './models/heart.glb',
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;

        const lvBase = new THREE.Vector3(0.77, -1.8, -1.13).multiplyScalar(CM);
        const lvAxis = new THREE.Vector3(0.482, -0.439, 0.758).normalize();

        const parts: THREE.Mesh[] = [];
        model.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) parts.push(m);
        });

        for (const m of parts) {
          const name = (m.name || '').toLowerCase();
          m.material = paletteMaterial(name, state.dim);
          const geom = m.geometry;
          geom.computeBoundingSphere();
          state.tris += (geom.index ? geom.index.count : geom.attributes.position.count) / 3;
        }

        // ventricles and everything inside them ride the same pivot, so the
        // septum and papillary muscles move with the walls instead of tearing away
        const ventricular = /ventricle|septum|papillary/;
        const atrial = /atrium/;
        for (const m of parts) {
          const name = (m.name || '').toLowerCase();
          if (ventricular.test(name)) {
            const p = pivotFor(m, lvBase, lvAxis);
            if (p) ventricles.push({ pivot: p, lv: name.includes('left_ventricle') });
          } else if (atrial.test(name)) {
            const centre = name.includes('left')
              ? new THREE.Vector3(-0.58, 0.41, -2.13)
              : new THREE.Vector3(-3.93, -0.95, 1.44);
            const base = centre.multiplyScalar(CM);
            atria.push({ obj: m, base });
          }
        }

        // frame the model: centre it, then pull the camera back to fit
        const box = new THREE.Box3().setFromObject(model);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        radius = sphere.radius;
        const centre = sphere.center;
        model.position.sub(centre);
        root.add(model);
        root.rotation.set(0.1, SWAY_CENTRE, 0.06);

        resize();
        state.ready = true;
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) hold();
        onReady?.();
        draw(0);
        if (!still) loop();
      },
      undefined,
      () => {
        // no model, no swap: the SVG heart stays in place
      },
    );

    function draw(seconds: number) {
      const beat = TIMING.beat;
      const t = (seconds % beat) / beat;

      // systole: 0 -> 1 -> 0 across the first third of the cycle
      const sys = state.forceContract ?? (t < 0.34 ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.34) : 0);
      // atrial kick late in the cycle, small and its own motion
      const atr = t > 0.8 ? 0.5 - 0.5 * Math.cos((Math.PI * (t - 0.8)) / 0.2) : 0;
      state.contract = Number(sys.toFixed(3));

      for (const v of ventricles) {
        v.pivot.scale.set(1 + 0.055 * sys, 1 - 0.095 * sys, 1 + 0.055 * sys);
      }
      for (const a of atria) {
        a.obj.scale.setScalar(1 - 0.05 * atr);
      }

      /* the specimen has a cut face: a full revolution would show the chambers
         from inside, so the hero sways within the exterior arc instead */
      root.rotation.y = state.yaw ?? SWAY_CENTRE + SWAY * Math.sin((seconds * Math.PI * 2) / SWAY_PERIOD);
      renderer.render(scene, camera);
      state.frames += 1;
      state.draws = renderer.info.render.calls;
    }

    const start = performance.now();
    let lastDraw = 0;
    /* The scene animates for its opening beats and then stops: the resting pulse you see after that
       is a CSS transform on the frame it left behind, which costs the main thread nothing. Drawing
       sixty frames a second forever was the most expensive thing on the page, and a heartbeat does
       not need three.js to keep time. */
    const INTRO_MS = 1700;
    function loop() {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const now = performance.now();
      // 30 fps is plenty for a contraction this slow, and halves what this layer costs
      if (now - lastDraw < 33) return;
      lastDraw = now;
      draw((now - start) / 1000);
      if (now - start > INTRO_MS) {
        cancelAnimationFrame(raf);
        raf = 0;
        stillFrame = true;
        drop();
        if (!prefersReducedMotion()) {
          const cv = renderer.domElement;
          cv.style.animation = 'ng-heart-pulse 830ms cubic-bezier(.33,0,.67,1) infinite';
          cv.style.transformOrigin = '50% 55%';
          cv.style.willChange = 'transform';
        }
        draw(INTRO_MS / 1000);
      }
    }

    let stillFrame = false;
    let holds = false;
    const hold = () => { if (!holds) { holds = true; acquireFrameBudget(); } };
    const drop = () => { if (holds) { holds = false; releaseFrameBudget(); } };
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((e) => e.isIntersecting);
      if (visible && state.ready) hold();
      else drop();
    }, { threshold: 0.01 });
    io.observe(el);

    const ro = new ResizeObserver(() => { if (state.ready) { resize(); if (stillFrame) draw(INTRO_MS / 1000); } });
    ro.observe(el);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      drop();
      io.disconnect();
      ro.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
      delete (window as any).__ngHeart;
    };
  }, []);

  return <div ref={host} className="heart-canvas" aria-hidden />;
}
