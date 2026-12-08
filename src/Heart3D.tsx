import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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

/* Driven from draw(): the beat strength, and the clock the wet highlight travels on. */
const U_TIME = { value: 0 };
const U_PULSE = { value: 0 };

/* A wet surface, not a painted one. Three things do the work, all of them in the material:
   a clearcoat over a rougher base (a moist membrane over tissue rather than plastic), a warm
   rim that stands in for light carried through the wall, and one virtual light circling in
   front of the specimen so the highlight travels as it beats. The model is an atlas scan with
   baked per-structure colours, so none of this can come from a texture. */
function paletteMaterial(name: string, dim: number, cheap = false) {
  /* the microrelief costs two more evaluations of the value noise on every fragment: four in
     total, thirty-two sin() per pixel. On a phone the grain alone carries the surface, so the
     normal perturbation is the part that goes. */
  const relief = cheap
    ? ''
    : `float e = 0.0025;
          float gx = ngNoise((vObjPos + vec3(e, 0.0, 0.0)) * 190.0) - g1;
          float gy = ngNoise((vObjPos + vec3(0.0, e, 0.0)) * 190.0) - g1;
          nW = normalize(nW + vec3(gx, gy, 0.0) * 9.0);`;
  const make = (hex: number, rough: number, metal: number, em: number, coat = 1) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex).multiplyScalar(dim),
      roughness: rough,
      metalness: metal,
      clearcoat: coat,
      clearcoatRoughness: 0.46,
      emissive: new THREE.Color(hex).multiplyScalar(em),
      transparent: false,
      side: THREE.DoubleSide,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = U_TIME;
      shader.uniforms.uPulse = U_PULSE;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObjPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform float uPulse;
          varying vec3 vObjPos;
          float ngHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float ngNoise(vec3 p){
            vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(ngHash(i), ngHash(i + vec3(1,0,0)), f.x), mix(ngHash(i + vec3(0,1,0)), ngHash(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(ngHash(i + vec3(0,0,1)), ngHash(i + vec3(1,0,1)), f.x), mix(ngHash(i + vec3(0,1,1)), ngHash(i + vec3(1,1,1)), f.x), f.y), f.z);
          }`)
        .replace('#include <opaque_fragment>', `
          vec3 nW = normalize(vNormal);
          vec3 vW = normalize(vViewPosition);

          /* The surface is not one flat colour. Two octaves of grain, and a gradient of it that
             bends the normal, so the wall has microrelief instead of a smooth painted skin. The
             atlas mesh carries no texture and no uv set, so this is the only honest way to give
             it one - generated, not photographed. */
          float g1 = ngNoise(vObjPos * 190.0);
          float g2 = ngNoise(vObjPos * 62.0);
          float grain = 0.68 * g1 + 0.32 * g2;
          ${relief}

          /* light carried through the wall: a wrapped diffuse plus a red-shifted edge */
          float wrap = clamp(dot(nW, vW) * 0.5 + 0.5, 0.0, 1.0);
          outgoingLight += vec3(0.30, 0.045, 0.035) * pow(1.0 - wrap, 2.2) * (0.55 + 0.45 * uPulse);
          outgoingLight *= 0.80 + 0.40 * grain;
          #include <opaque_fragment>`);
    };
    return mat;
  };

  /* One specimen, several tissues. The atlas mesh carries named structures and nothing else -
     there is no material map to read - so the zones are the variation: the ventricular wall is
     duller and darker than the atria, the fat that carries the coronaries is paler and much
     rougher, the great vessels are smoother and greyer, the valves paler still. A single finish
     over all of it is what makes a scan read as a model. */
  if (name.includes('valve')) return make(ANATOMY.valve, 0.62, 0.01, 0.03, 0.18);
  if (name.includes('fat') || name.includes('adipose')) return make(0xc9a99a, 0.86, 0.0, 0.02, 0.06);
  if (name.includes('pulmonary_artery') || name.includes('pulmonary_trunk')) return make(ANATOMY.pulmonaryArtery, 0.44, 0.06, 0.03, 0.22);
  if (name.includes('vein') || name.includes('cava')) return make(ANATOMY.vein, 0.46, 0.06, 0.03, 0.22);
  if (name.includes('vessel')) return make(ANATOMY.artery, 0.40, 0.06, 0.03, 0.26);
  if (name.includes('atrium')) return make(ANATOMY.atrium, 0.52, 0.03, 0.03, 0.30);
  if (name.includes('left_ventricle') || name.includes('right_ventricle') || name.includes('septum')) return make(ANATOMY.myocardium, 0.58, 0.03, 0.03, 0.26);
  return make(ANATOMY.myocardium, 0.56, 0.03, 0.03, 0.28);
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

/* Idle motion only, and a yaw only: three degrees, no pitch. This specimen is an atlas
   heart with deliberate cut planes, and any rotation off its own orientation walks onto
   one of them - a pitch tips the trimmed vessel ends toward the viewer and the top of
   the heart becomes a row of flat lids. */
const SWAY = 0.052;
/* the model's own orientation, which is the only one that presents a closed silhouette:
   coronary tree across the face, pulmonary trunk at the top edge, the cut ends a sliver */
const SWAY_CENTRE = 0;
const SWAY_PERIOD = 26;

const __M = (n: string) => { try { performance.mark(n); } catch (e) {} };
__M('ng:module-start');

export function Heart3D({ onReady, onFirstFrame }: { onReady?: () => void; onFirstFrame?: () => void }) {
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
    /* photographed, not rendered: ACES rolls the highlights off instead of clipping them, and a
       soft studio environment gives the surface something real to reflect - the shine comes from
       the room now, not from a spotlight following the wall */
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    el.appendChild(renderer.domElement);
    __M('ng:renderer');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.001, 20);

    scene.add(new THREE.AmbientLight(PALETTE.navy, 0.75));
    const key = new THREE.DirectionalLight(0xfff2ee, 1.45);
    key.position.set(0.22, 0.34, 0.42);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.42);
    fill.position.set(-0.4, 0.1, 0.3);
    scene.add(fill);
    // a low front fill so the recesses read as anatomy rather than holes
    const front = new THREE.DirectionalLight(0xffe9e2, 0.34);
    front.position.set(0.1, -0.2, 0.6);
    scene.add(front);
    /* the accent rim: upper left, behind the specimen, so the left edge carries a bright
       teal edge and the cut plane on the upper left falls away into shadow instead of
       reading as a flat lid */
    const rim = new THREE.PointLight(PALETTE.teal, 3.2, 1.5, 2);
    rim.position.set(-0.72, 0.5, -0.62);
    scene.add(rim);
    /* a second, dimmer accent from the same side but in front, so the rim wraps the
       silhouette rather than lighting only the back edge */
    const rim2 = new THREE.PointLight(PALETTE.teal, 0.5, 1.2, 2);
    rim2.position.set(-0.62, 0.05, -0.1);
    scene.add(rim2);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.38;
    pmrem.dispose();
    __M('ng:scene-env');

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

    let specimen: THREE.Object3D | null = null;
    let ventricles: { pivot: THREE.Group; lv: boolean; rest: THREE.Quaternion }[] = [];
    const vessels: { obj: THREE.Object3D; slow: boolean }[] = [];
    let atria: Rig['atria'] = [];
    /* bounding sphere radius, for a camera distance that stays put */
    let radius = 0.12;

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      /* A pinned distance, computed from the bounding sphere and never refitted per frame:
         rotating changes the sphere and the heart would breathe in size for the wrong
         reason. 0.78 of the fit leaves it filling about two thirds of the frame; on a
         portrait stage the width is the binding edge, so the fit uses the narrower of the
         two half-angles and the sides never crop. */
      const halfV = (camera.fov * Math.PI) / 360;
      const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
      /* how much of the frame the specimen fills, per breakpoint: the phone wants the
         heart large in a narrow column, the desktop wants it at a fixed 240px so the cut
         plane does not grow with it */
      const fill = parseFloat(getComputedStyle(el).getPropertyValue('--heart-fill')) || 0.78;
      const dist = (radius / Math.tan(Math.min(halfV, halfH))) * fill;
      camera.position.set(0, 0, dist);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };

    const loader = new GLTFLoader();
    /* the specimen ships meshopt-compressed: same 21,644 triangles and the same
       pixels, 145 KB on the wire instead of 465 KB. The decoder is 25 KB and
       joins this lazy chunk, so it never touches the first question. */
    loader.setMeshoptDecoder(MeshoptDecoder);
    __M('ng:glb-request');
    loader.load(
      /* site-root path: './models/heart.glb' resolves under whatever page the hero is on,
         so every deep link asked for /nursegulf/<route>/models/heart.glb and got a 404 */
      ((import.meta as any).env?.BASE_URL || '/') + 'models/heart.glb',
      (gltf) => {
        if (disposed) return;
        __M('ng:glb-parsed');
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
          const mat = paletteMaterial(name, state.dim, tier >= 1);
          /* the specimen carries six per-structure colours (artery, pulmonary, vein,
             muscle, atrium, valve). Repainting by mesh name would flatten them into one
             tissue tone, so the loaded colour wins and the palette only supplies the
             lighting model. */
          const orig = m.material as THREE.MeshStandardMaterial | undefined;
          if (orig && (orig as any).color) {
            /* the specimen's muscle tone is darker than the tissue the hero was built
               around, and against a near-black page it sinks. Lift the muscle only:
               the vessel colours stay as loaded so the coronaries keep their contrast */
            /* the atlas tone leads. The muscle is taken a shade darker and a little less
               saturated - real myocardium is a dull red-brown, not a bright red - and lifted
               only as far as it takes to keep it off the near-black page */
            const lift = name.includes('muscle') ? 1.06 : 1;
            mat.color.copy((orig as any).color).multiplyScalar(state.dim * lift);
            if (name.includes('muscle')) mat.color.offsetHSL(0, -0.07, -0.035);
            mat.emissive.copy(mat.color).multiplyScalar(name.includes('muscle') ? 0.1 : 0.05);
          }
          /* The right atrium wall is the one surface in this specimen whose normals
             barely vary, so the key light lands flat across its whole face and it reads
             as a sheet of paper glued to the side rather than tissue that happens to be
             facing the light. Corrected in material only: albedo down to the ventricular
             wall's value and roughness up so the specular spreads instead of forming a
             highlight. The rim light still catches its edge. Geometry untouched - hiding
             the node opens a hole where the atrium should be. */
          if (name.includes('right-atrium-wall')) {
            mat.color.multiplyScalar(0.62);
            mat.emissive.copy(mat.color).multiplyScalar(0.05);
            mat.roughness = 0.82;
            mat.metalness = 0;
          }
          m.material = mat;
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
            if (p) ventricles.push({ pivot: p, lv: name.includes('left_ventricle'), rest: p.quaternion.clone() });
          } else if (atrial.test(name)) {
            const centre = name.includes('left')
              ? new THREE.Vector3(-0.58, 0.41, -2.13)
              : new THREE.Vector3(-3.93, -0.95, 1.44);
            const base = centre.multiplyScalar(CM);
            atria.push({ obj: m, base });
          } else if (/aorta|pulmonary_trunk|pulmonary_artery|cava/.test(name)) {
            /* the great vessels move on their own, later clock; the vena cava barely moves */
            vessels.push({ obj: m, slow: name.includes('cava') });
          }
        }

        // frame the model on the union of its meshes: setFromObject over the whole
        // scene graph also measures empty and helper nodes, and an inflated box shrinks
        // the fit until the heart floats small in the middle of its stage.
        specimen = model;
        root.add(model);
        /* centre the specimen on its own bounding sphere and leave its orientation alone:
           the model is authored in the pose that reads, and every rotation off zero turns
           one of the atlas cut planes toward the camera */
        const box = new THREE.Box3().setFromObject(root);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        root.position.sub(sphere.center);
        root.rotation.set(0, 0, 0);
        radius = sphere.radius;

        resize();
        state.ready = true;
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) hold();
        /* Compile before the first frame, asynchronously: the program is large and compiling it
           inside draw() stalls the main thread for the whole compile, which is the second half of
           the landing page's opening freeze. */
        const firstFrame = () => {
          if (disposed) return;
          onReady?.();
          draw(0);
          if (!still) loop();
        };
        const asyncCompile = renderer as unknown as { compileAsync?: (s: THREE.Scene, c: THREE.Camera) => Promise<unknown> };
        if (typeof asyncCompile.compileAsync === 'function') {
          asyncCompile.compileAsync(scene, camera).then(firstFrame).catch(firstFrame);
        } else {
          firstFrame();
        }
      },
      undefined,
      () => {
        // no model, no swap: the SVG heart stays in place
      },
    );

    /* A resting heart at about 75 bpm, with the two things that make a beat read as a beat rather
       than as a breath: the atria go first and the ventricles follow after the AV delay, and the
       motion is shortening along the long axis with a little torsion, not a scale. */
    const BEAT = 0.8;
    const AV = 0.14;
    const pulse = (p: number, a: number, b: number) => {
      if (p <= a || p >= b) return 0;
      const u = (p - a) / (b - a);
      /* a fast squeeze and a slower release, which is what a contraction looks like */
      return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 2);
    };
    /* sinus rhythm is not metronomic: the interval wanders by a few percent, deterministically */
    const phaseOf = (seconds: number) => {
      let t = seconds;
      let i = 0;
      let len = BEAT;
      while (t >= len) { t -= len; i += 1; len = BEAT * (1 + 0.045 * Math.sin(i * 2.399)); }
      return t / len;
    };
    const TORSION = new THREE.Quaternion();

    function draw(seconds: number) {
      const p = phaseOf(seconds);
      const atrial = pulse(p, 0.0, 0.14);
      const vent = pulse(p, AV, 0.52);
      const late = pulse(p, 0.30, 0.72);
      state.contract = Number(vent.toFixed(3));

      for (const v of ventricles) {
        /* base to apex: the pivot's local Y is the long axis, so a shorter Y with a wider X/Z is
           the wall thickening as the chamber empties. The amplitude is small on purpose - a
           resting heart barely changes its outline. */
        v.pivot.scale.set(1 + 0.026 * vent, 1 - 0.052 * vent, 1 + 0.026 * vent);
        TORSION.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.05 * vent);
        v.pivot.quaternion.copy(v.rest).multiply(TORSION);
      }
      for (const a of atria) {
        a.obj.scale.setScalar(1 - 0.032 * atrial);
      }
      for (const g of vessels) {
        g.obj.scale.setScalar(1 + (g.slow ? 0.004 : 0.012) * late);
      }

      /* the specimen has a cut face: a full revolution would show the chambers
         from inside, so the hero sways within the exterior arc instead */
      root.rotation.y = state.yaw ?? SWAY_CENTRE + SWAY * Math.sin((seconds * Math.PI * 2) / SWAY_PERIOD);
      U_TIME.value = seconds;
      U_PULSE.value = vent;
      if (!(window as any).__ngFirstDraw) { (window as any).__ngFirstDraw = 1; __M('ng:first-render-start'); }
      renderer.render(scene, camera);
      if (!(window as any).__ngFirstRenderDone) { (window as any).__ngFirstRenderDone = 1; __M('ng:first-render-done'); requestAnimationFrame(() => { __M('ng:first-frame-painted'); onFirstFrame?.(); }); }
      state.frames += 1;
      state.draws = renderer.info.render.calls;
    }

    const start = performance.now();
    let lastDraw = 0;
    /* The scene animates for its opening beats and then stops: the resting pulse you see after that
       is a CSS transform on the frame it left behind, which costs the main thread nothing. Drawing
       sixty frames a second forever was the most expensive thing on the page, and a heartbeat does
       not need three.js to keep time. */
    /* long enough to carry two beats and to let the highlight travel across the wall, short
       enough that it is over before the background field finishes its own intro: two live
       WebGL layers at once is the one thing this page cannot afford. */
    const INTRO_MS = 4200;
    /* a handle for measurement and for the harness: draw(t) renders one frame at time t */
    (window as unknown as { __ngHeart?: unknown }).__ngHeart = { draw, state };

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
        /* rest on a neutral pose rather than wherever the intro happened to stop */
        draw(TIMING.beat);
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
