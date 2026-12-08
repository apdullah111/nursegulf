import { jsx } from "react/jsx-runtime";
import { useRef, useEffect } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { w as webglAvailable, g as detectTier, p as prefersReducedMotion } from "../prerender.mjs";
import "react-dom/server";
import "@tabler/icons-react";
import "react-dom";
const PALETTE = {
  teal: 1283207,
  navy: 1391440
};
const ANATOMY = {
  myocardium: 8199460,
  atrium: 11027532,
  artery: 12278371,
  pulmonaryArtery: 4157096,
  vein: 5917324,
  valve: 14207410
};
const TIMING = {
  beat: 4.2
};
let owners = 0;
const subs = /* @__PURE__ */ new Set();
const emit = () => {
  const paused = owners > 0;
  subs.forEach((f) => f(paused));
};
function acquireFrameBudget() {
  owners += 1;
  if (owners === 1) emit();
}
function releaseFrameBudget() {
  owners = Math.max(0, owners - 1);
  if (owners === 0) emit();
}
const CM = 0.01;
const U_TIME = { value: 0 };
const U_PULSE = { value: 0 };
function paletteMaterial(name, dim, cheap = false) {
  const relief = cheap ? "" : `float e = 0.0025;
          float gx = ngNoise((vObjPos + vec3(e, 0.0, 0.0)) * 190.0) - g1;
          float gy = ngNoise((vObjPos + vec3(0.0, e, 0.0)) * 190.0) - g1;
          nW = normalize(nW + vec3(gx, gy, 0.0) * 9.0);`;
  const make = (hex, rough, metal, em, coat = 1) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex).multiplyScalar(dim),
      roughness: rough,
      metalness: metal,
      clearcoat: coat,
      clearcoatRoughness: 0.46,
      emissive: new THREE.Color(hex).multiplyScalar(em),
      transparent: false,
      side: THREE.DoubleSide
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = U_TIME;
      shader.uniforms.uPulse = U_PULSE;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObjPos;").replace("#include <begin_vertex>", "#include <begin_vertex>\n  vObjPos = position;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
          uniform float uTime;
          uniform float uPulse;
          varying vec3 vObjPos;
          float ngHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float ngNoise(vec3 p){
            vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(ngHash(i), ngHash(i + vec3(1,0,0)), f.x), mix(ngHash(i + vec3(0,1,0)), ngHash(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(ngHash(i + vec3(0,0,1)), ngHash(i + vec3(1,0,1)), f.x), mix(ngHash(i + vec3(0,1,1)), ngHash(i + vec3(1,1,1)), f.x), f.y), f.z);
          }`).replace("#include <opaque_fragment>", `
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
  if (name.includes("valve")) return make(ANATOMY.valve, 0.62, 0.01, 0.03, 0.18);
  if (name.includes("fat") || name.includes("adipose")) return make(13216154, 0.86, 0, 0.02, 0.06);
  if (name.includes("pulmonary_artery") || name.includes("pulmonary_trunk")) return make(ANATOMY.pulmonaryArtery, 0.44, 0.06, 0.03, 0.22);
  if (name.includes("vein") || name.includes("cava")) return make(ANATOMY.vein, 0.46, 0.06, 0.03, 0.22);
  if (name.includes("vessel")) return make(ANATOMY.artery, 0.4, 0.06, 0.03, 0.26);
  if (name.includes("atrium")) return make(ANATOMY.atrium, 0.52, 0.03, 0.03, 0.3);
  if (name.includes("left_ventricle") || name.includes("right_ventricle") || name.includes("septum")) return make(ANATOMY.myocardium, 0.58, 0.03, 0.03, 0.26);
  return make(ANATOMY.myocardium, 0.56, 0.03, 0.03, 0.28);
}
function pivotFor(obj, base, axis) {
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
const SWAY = 0.052;
const SWAY_CENTRE = 0;
const SWAY_PERIOD = 26;
const __M = (n) => {
  try {
    performance.mark(n);
  } catch (e) {
  }
};
__M("ng:module-start");
function Heart3D({ onReady, onFirstFrame }) {
  const host = useRef(null);
  useEffect(() => {
    const el = host.current;
    if (!el || !webglAvailable()) return;
    const tier = detectTier();
    const still = prefersReducedMotion();
    let disposed = false;
    let raf = 0;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: tier === 0, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier === 0 ? 2 : 1.5));
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    el.appendChild(renderer.domElement);
    __M("ng:renderer");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 1e-3, 20);
    scene.add(new THREE.AmbientLight(PALETTE.navy, 0.75));
    const key = new THREE.DirectionalLight(16773870, 1.45);
    key.position.set(0.22, 0.34, 0.42);
    scene.add(key);
    const fill = new THREE.DirectionalLight(14674431, 0.42);
    fill.position.set(-0.4, 0.1, 0.3);
    scene.add(fill);
    const front = new THREE.DirectionalLight(16771554, 0.34);
    front.position.set(0.1, -0.2, 0.6);
    scene.add(front);
    const rim = new THREE.PointLight(PALETTE.teal, 3.2, 1.5, 2);
    rim.position.set(-0.72, 0.5, -0.62);
    scene.add(rim);
    const rim2 = new THREE.PointLight(PALETTE.teal, 0.5, 1.2, 2);
    rim2.position.set(-0.62, 0.05, -0.1);
    scene.add(rim2);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.38;
    pmrem.dispose();
    __M("ng:scene-env");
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
      yaw: null,
      forceContract: null
    };
    window.__ngHeart = state;
    let ventricles = [];
    const vessels = [];
    let atria = [];
    let radius = 0.12;
    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const halfV = camera.fov * Math.PI / 360;
      const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
      const fill2 = parseFloat(getComputedStyle(el).getPropertyValue("--heart-fill")) || 0.78;
      const dist = radius / Math.tan(Math.min(halfV, halfH)) * fill2;
      camera.position.set(0, 0, dist);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    __M("ng:glb-request");
    loader.load(
      /* site-root path: './models/heart.glb' resolves under whatever page the hero is on,
         so every deep link asked for /nursegulf/<route>/models/heart.glb and got a 404 */
      "/nursegulf/models/heart.glb",
      (gltf) => {
        if (disposed) return;
        __M("ng:glb-parsed");
        const model = gltf.scene;
        const lvBase = new THREE.Vector3(0.77, -1.8, -1.13).multiplyScalar(CM);
        const lvAxis = new THREE.Vector3(0.482, -0.439, 0.758).normalize();
        const parts = [];
        model.traverse((o) => {
          const m = o;
          if (m.isMesh) parts.push(m);
        });
        for (const m of parts) {
          const name = (m.name || "").toLowerCase();
          const mat = paletteMaterial(name, state.dim, tier >= 1);
          const orig = m.material;
          if (orig && orig.color) {
            const lift = name.includes("muscle") ? 1.06 : 1;
            mat.color.copy(orig.color).multiplyScalar(state.dim * lift);
            if (name.includes("muscle")) mat.color.offsetHSL(0, -0.07, -0.035);
            mat.emissive.copy(mat.color).multiplyScalar(name.includes("muscle") ? 0.1 : 0.05);
          }
          if (name.includes("right-atrium-wall")) {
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
        const ventricular = /ventricle|septum|papillary/;
        const atrial = /atrium/;
        for (const m of parts) {
          const name = (m.name || "").toLowerCase();
          if (ventricular.test(name)) {
            const p = pivotFor(m, lvBase, lvAxis);
            if (p) ventricles.push({ pivot: p, lv: name.includes("left_ventricle"), rest: p.quaternion.clone() });
          } else if (atrial.test(name)) {
            const centre = name.includes("left") ? new THREE.Vector3(-0.58, 0.41, -2.13) : new THREE.Vector3(-3.93, -0.95, 1.44);
            const base = centre.multiplyScalar(CM);
            atria.push({ obj: m, base });
          } else if (/aorta|pulmonary_trunk|pulmonary_artery|cava/.test(name)) {
            vessels.push({ obj: m, slow: name.includes("cava") });
          }
        }
        root.add(model);
        const box = new THREE.Box3().setFromObject(root);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        root.position.sub(sphere.center);
        root.rotation.set(0, 0, 0);
        radius = sphere.radius;
        resize();
        state.ready = true;
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) hold();
        const firstFrame = () => {
          if (disposed) return;
          onReady == null ? void 0 : onReady();
          draw(0);
          if (!still) loop();
        };
        const asyncCompile = renderer;
        if (typeof asyncCompile.compileAsync === "function") {
          asyncCompile.compileAsync(scene, camera).then(firstFrame).catch(firstFrame);
        } else {
          firstFrame();
        }
      },
      void 0,
      () => {
      }
    );
    const BEAT = 0.8;
    const AV = 0.14;
    const pulse = (p, a, b) => {
      if (p <= a || p >= b) return 0;
      const u = (p - a) / (b - a);
      return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 2);
    };
    const phaseOf = (seconds) => {
      let t = seconds;
      let i = 0;
      let len = BEAT;
      while (t >= len) {
        t -= len;
        i += 1;
        len = BEAT * (1 + 0.045 * Math.sin(i * 2.399));
      }
      return t / len;
    };
    const TORSION = new THREE.Quaternion();
    function draw(seconds) {
      const p = phaseOf(seconds);
      const atrial = pulse(p, 0, 0.14);
      const vent = pulse(p, AV, 0.52);
      const late = pulse(p, 0.3, 0.72);
      state.contract = Number(vent.toFixed(3));
      for (const v of ventricles) {
        v.pivot.scale.set(1 + 0.026 * vent, 1 - 0.052 * vent, 1 + 0.026 * vent);
        TORSION.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.05 * vent);
        v.pivot.quaternion.copy(v.rest).multiply(TORSION);
      }
      for (const a of atria) {
        a.obj.scale.setScalar(1 - 0.032 * atrial);
      }
      for (const g of vessels) {
        g.obj.scale.setScalar(1 + (g.slow ? 4e-3 : 0.012) * late);
      }
      root.rotation.y = state.yaw ?? SWAY_CENTRE + SWAY * Math.sin(seconds * Math.PI * 2 / SWAY_PERIOD);
      U_TIME.value = seconds;
      U_PULSE.value = vent;
      if (!window.__ngFirstDraw) {
        window.__ngFirstDraw = 1;
        __M("ng:first-render-start");
      }
      renderer.render(scene, camera);
      if (!window.__ngFirstRenderDone) {
        window.__ngFirstRenderDone = 1;
        __M("ng:first-render-done");
        requestAnimationFrame(() => {
          __M("ng:first-frame-painted");
          onFirstFrame == null ? void 0 : onFirstFrame();
        });
      }
      state.frames += 1;
      state.draws = renderer.info.render.calls;
    }
    const start = performance.now();
    let lastDraw = 0;
    const INTRO_MS = 4200;
    window.__ngHeart = { draw, state };
    function loop() {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const now = performance.now();
      if (now - lastDraw < 33) return;
      lastDraw = now;
      draw((now - start) / 1e3);
      if (now - start > INTRO_MS) {
        cancelAnimationFrame(raf);
        raf = 0;
        stillFrame = true;
        drop();
        if (!prefersReducedMotion()) {
          const cv = renderer.domElement;
          cv.style.animation = "ng-heart-pulse 830ms cubic-bezier(.33,0,.67,1) infinite";
          cv.style.transformOrigin = "50% 55%";
          cv.style.willChange = "transform";
        }
        draw(TIMING.beat);
      }
    }
    let stillFrame = false;
    let holds = false;
    const hold = () => {
      if (!holds) {
        holds = true;
        acquireFrameBudget();
      }
    };
    const drop = () => {
      if (holds) {
        holds = false;
        releaseFrameBudget();
      }
    };
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((e) => e.isIntersecting);
      if (visible && state.ready) hold();
      else drop();
    }, { threshold: 0.01 });
    io.observe(el);
    const ro = new ResizeObserver(() => {
      if (state.ready) {
        resize();
        if (stillFrame) draw(INTRO_MS / 1e3);
      }
    });
    ro.observe(el);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      drop();
      io.disconnect();
      ro.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
      delete window.__ngHeart;
    };
  }, []);
  return /* @__PURE__ */ jsx("div", { ref: host, className: "heart-canvas", "aria-hidden": true });
}
export {
  Heart3D
};
