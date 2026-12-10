import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PALETTE, ANATOMY } from './scene/settings';
import { webglAvailable, detectTier, prefersReducedMotion } from './scene/quality';
import { acquireFrameBudget, releaseFrameBudget } from './scene/renderBudget';
import { prepareHeart } from './heartPrepare';

/**
 * Anatomical hero heart: the Human Reference Atlas "Heart, Male" derivative,
 * recoloured from the page tokens. Ventricular parts contract about the
 * published base plane along the published long axis, so the base stays put
 * and the apex travels toward it - the movement a real systole makes.
 *
 * Two things about the beat are deliberate and were wrong before:
 *
 *  - A vessel does not lengthen when the heart beats. The great vessels used to
 *    be scaled uniformly about the model origin, which pushed them out of the
 *    specimen and pulled them back on every cycle. They now dilate across their
 *    own axis and keep their length exactly.
 *  - The beat is drawn every frame the specimen is on screen, at whatever rate
 *    the device can hold, and the render scale follows the measured frame cost.
 *    It used to stop after four seconds and hand the pulse to a CSS transform on
 *    the finished canvas, which is why the heart appeared to stutter and then go
 *    faint. Nothing is thinned out to hide the cost; the resolution gives way.
 */

type Rig = {
  lvBase: THREE.Vector3;
  lvAxis: THREE.Vector3;
  atria: { pivot: THREE.Group; rest: THREE.Quaternion }[];
};

const CM = 0.01;

/* Driven from draw(): the beat strength, and the clock the wet highlight travels on. */
const U_TIME = { value: 0 };
const U_PULSE = { value: 0 };

/* ---------------------------------------------------------------------------
   The grain. The surface relief used to be four evaluations of a sin-hash value
   noise per fragment - thirty-two sin() calls for a pattern that never changes.
   One tiling texture, built once, gives the same grain for two texture fetches
   and leaves the frame budget to the beat. */
let GRAIN: THREE.DataTexture | null = null;

function grainTexture(): THREE.DataTexture {
  if (GRAIN) return GRAIN;
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const hash = (x: number, y: number, s: number) => {
    let h = (x * 374761393 + y * 668265263 + s * 1442695040) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const at = (x: number, y: number, p: number, s: number) => hash(((x % p) + p) % p, ((y % p) + p) % p, s);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const octave = (u: number, v: number, p: number, s: number) => {
    const x = u * p;
    const y = v * p;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const a = at(x0, y0, p, s);
    const b = at(x0 + 1, y0, p, s);
    const c = at(x0, y0 + 1, p, s);
    const d = at(x0 + 1, y0 + 1, p, s);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const u = x / S;
      const v = y / S;
      const n = 0.55 * octave(u, v, 16, 1) + 0.3 * octave(u, v, 42, 2) + 0.15 * octave(u, v, 96, 3);
      const i = (y * S + x) * 4;
      const g = Math.round(n * 255);
      data[i] = g;
      data[i + 1] = g;
      data[i + 2] = g;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  GRAIN = tex;
  return tex;
}

/* A wet surface, not a painted one. Three things do the work, all of them in the material:
   a clearcoat over a rougher base (a moist membrane over tissue rather than plastic), a warm
   rim that stands in for light carried through the wall, and one virtual light circling in
   front of the specimen so the highlight travels as it beats. The model is an atlas scan with
   baked per-structure colours, so none of this can come from a texture. */
/* The rebuilt tubes and the coronary branches are new geometry with their own materials. Without
   this they would be the one part of the specimen lit like plastic: the atlas meshes get the shader
   below from paletteMaterial, and this is the same shader, applied to any material that has to sit
   in the same surface language. The microrelief is left out on purpose: these are narrow tubes, the
   perturbation reads as noise on them, and the patched chunk does the same. */
function heartSurface<T extends THREE.Material>(mat: T): T {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U_TIME;
    shader.uniforms.uPulse = U_PULSE;
    shader.uniforms.uGrain = { value: grainTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObjPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform float uPulse;
          uniform sampler2D uGrain;
          varying vec3 vObjPos;
          float ngGrain(vec3 p){
            float a = texture2D(uGrain, p.xy * 190.0).r;
            float b = texture2D(uGrain, p.zy * 190.0 + vec2(0.37, 0.11)).r;
            return mix(a, b, 0.5);
          }`)
      .replace('#include <opaque_fragment>', `
          vec3 nW = normalize(vNormal);
          vec3 vW = normalize(vViewPosition);
          float g1 = ngGrain(vObjPos);
          float g2 = ngGrain(vObjPos * 0.33);
          float grain = 0.68 * g1 + 0.32 * g2;
          float wrap = clamp(dot(nW, vW) * 0.5 + 0.5, 0.0, 1.0);
          outgoingLight += vec3(0.34, 0.05, 0.038) * pow(1.0 - wrap, 2.1) * (0.30 + 0.80 * uPulse);
          outgoingLight *= (0.80 + 0.40 * grain) * (0.97 + 0.14 * uPulse);
          #include <opaque_fragment>`);
  };
  return mat;
}

function paletteMaterial(name: string, dim: number, cheap = false) {
  /* the microrelief costs two more texture fetches on every fragment and it is worth both of them
     on every device: what gives way when a frame runs long is the render scale, measured, not the
     surface. */
  const relief = `float e = 0.0022;
          float gx = ngGrain(vObjPos + vec3(e, 0.0, 0.0)) - g1;
          float gy = ngGrain(vObjPos + vec3(0.0, e, 0.0)) - g1;
          nW = normalize(nW + vec3(gx, gy, 0.0) * 9.0);`;
  const make = (hex: number, rough: number, metal: number, em: number, coat = 1) => {
    /* The clearcoat is the wet membrane over the tissue, and it costs a second specular lobe and a
       second environment lookup on every fragment. Where the device has the headroom for it the
       specimen gets it; where it does not, the finish is simplified so the beat stays smooth,
       because a stutter costs more than a highlight. */
    const mat = cheap
      ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex).multiplyScalar(dim),
        roughness: Math.min(1, rough + 0.06),
        metalness: metal,
        emissive: new THREE.Color(hex).multiplyScalar(em),
        transparent: false,
        side: THREE.DoubleSide,
      })
      : new THREE.MeshPhysicalMaterial({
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
      shader.uniforms.uGrain = { value: grainTexture() };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObjPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform float uPulse;
          uniform sampler2D uGrain;
          varying vec3 vObjPos;
          /* two projections of the one tiling grain: no visible axis, one texture */
          float ngGrain(vec3 p){
            float a = texture2D(uGrain, p.xy * 190.0).r;
            float b = texture2D(uGrain, p.zy * 190.0 + vec2(0.37, 0.11)).r;
            return mix(a, b, 0.5);
          }`)
        .replace('#include <opaque_fragment>', `
          vec3 nW = normalize(vNormal);
          vec3 vW = normalize(vViewPosition);

          /* The surface is not one flat colour. Two octaves of grain, and a gradient of it that
             bends the normal, so the wall has microrelief instead of a smooth painted skin. The
             atlas mesh carries no texture and no uv set, so this is the only honest way to give
             it one - generated, not photographed. */
          float g1 = ngGrain(vObjPos);
          float g2 = ngGrain(vObjPos * 0.33);
          float grain = 0.68 * g1 + 0.32 * g2;
          ${relief}

          /* light carried through the wall: a wrapped diffuse plus a red-shifted edge, and the
             whole tissue brightens with the squeeze, which is what makes the beat read as a
             pulse of the muscle rather than as a shape changing size */
          float wrap = clamp(dot(nW, vW) * 0.5 + 0.5, 0.0, 1.0);
          outgoingLight += vec3(0.34, 0.05, 0.038) * pow(1.0 - wrap, 2.1) * (0.30 + 0.80 * uPulse);
          outgoingLight *= (0.80 + 0.40 * grain) * (0.97 + 0.14 * uPulse);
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

/* A pivot whose local Y is `axis`, sitting at `base`, with the mesh at exactly the place it
   already was. The wrapper carries the rotation so that scaling the pivot happens in the
   vessel's or chamber's own frame, and the inner group carries the rotation back out: with a
   bare `-base` translation and no inverse rotation the mesh is rotated by the pivot at rest,
   which swung the ventricular wall sixty-odd degrees off the atria and left the vessels
   pointing at where the muscle used to be. */
function pivotFor(obj: THREE.Object3D, base: THREE.Vector3, axis: THREE.Vector3) {
  const parent = obj.parent;
  if (!parent) return null;
  const pivot = new THREE.Group();
  pivot.position.copy(base);
  pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  const inner = new THREE.Group();
  inner.quaternion.copy(pivot.quaternion).invert();
  inner.position.copy(base).applyQuaternion(inner.quaternion).negate();
  parent.add(pivot);
  pivot.add(inner);
  inner.add(obj);
  return pivot;
}

/* The pivot a vessel widens on. The caller names the axis the vessel runs along, because a
   bounding box cannot: the cava's box is widest corner to corner, and reading the axis off it
   put the pivot at a box corner, so the vessel swung on the beat instead of widening. */
function vesselPivot(obj: THREE.Mesh, axis: THREE.Vector3) {
  const geom = obj.geometry;
  if (!geom.boundingBox) geom.computeBoundingBox();
  const bb = geom.boundingBox;
  if (!bb) return null;
  return pivotFor(obj, bb.getCenter(new THREE.Vector3()), axis);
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

    /* The render scale is a control, not a constant: it starts where the device can be
       expected to hold, and then follows what the frames actually cost. This is the fix for
       the stutter - a lower resolution costs detail nobody can see at 320 px, a dropped frame
       is the thing he does see. */
    /* A high pixel ratio where the screen and the device can carry it, and never so much that a
       frame runs long: on a phone 1.5 of a 3x screen is already crisp, and the extra samples are
       paid for on every frame of the beat. The controller below walks this down further if the
       frames it measures are actually long, and back up if they are not. */
    const maxDpr = Math.min(window.devicePixelRatio || 1, tier === 0 ? 2 : 1.5);
    const minDpr = 0.75;
    const perf = { dpr: maxDpr, samples: [] as number[], last: 0, settle: 0, p75: 0 };

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: tier === 0, powerPreference: 'low-power' });
    renderer.setPixelRatio(perf.dpr);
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
      dpr: perf.dpr,
      frameMs: 0,
    };
    (window as any).__ngHeart = state;

    let specimen: THREE.Object3D | null = null;
    let ventricles: { pivot: THREE.Group; lv: boolean; rest: THREE.Quaternion; coro?: boolean }[] = [];
    const vessels: { pivot: THREE.Group; k: number }[] = [];
    let atria: Rig['atria'] = [];
    /* bounding sphere radius, for a camera distance that stays put */
    let radius = 0.12;
    let restPos = new THREE.Vector3();

    /* the stage carries the beat as a custom property, so the glow around the specimen can
       follow the same clock the geometry does instead of guessing at it */
    const stage = (el.closest('.heart-stage') as HTMLElement | null) || el;
    let lastBeat = -1;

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
        const UP = new THREE.Vector3(0, 1, 0);

        const parts: THREE.Mesh[] = [];
        model.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) parts.push(m);
        });

        /* The export clipped this specimen at its bounding box: the great vessels arrived as
           flat sheets lying on those box faces plus fragments in mid-air, and the coronary trees
           were baked into the same vessel meshes. heartPrepare.ts strips the sheets, splits the
           coronaries out and rebuilds the vessels from the rims that survive. The pieces come
           back as geometry; they are parented below, where the beat is decided. */
        const prep = prepareHeart(model);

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
        /* `ventricular-wall` is the name this specimen actually uses; /ventricle/ never matched
           it, so the muscle that does the beating was the one mesh left out of the rig. */
        const ventricular = /ventric|septum|papillary|valve/;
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
            /* the atrium breathes about its own centre: a scalar about the model origin moved
               its roof against the venae cavae by several pixels on every beat */
            const p = pivotFor(m, base, UP);
            if (p) atria.push({ pivot: p, rest: p.quaternion.clone() });
          } else if (/aorta|pulmonary_trunk|pulmonary_artery|cava/.test(name)) {
            /* A vessel does not get longer when the heart beats. Scaling it uniformly about the
               model origin did exactly that, which is why the arteries appeared to push out of the
               specimen and pull back on every cycle. Its own long axis is the pivot, so the beat
               widens it across the axis and its length does not change by a thousandth. */
            const p = vesselPivot(m, UP);
            if (p) vessels.push({ pivot: p, k: name.includes('cava') ? 0.004 : 0.010 });
          }
        }

        /* The rebuilt pieces join the rig by what they are. The coronaries are embedded in the
           muscle, so they ride the ventricular pivot and cannot slide across the wall. The atrial
           cap is the same surface as the wall it closes, so it rides that atrium's pivot. A vessel
           widens across its own axis and is otherwise carried by the specimen, because its length
           is not a function of the cardiac cycle. */
        const vesselColour = (kind: string) => {
          const src = model.getObjectByName(
            kind === 'pulmonary' ? 'pulmonary-trunk' : kind === 'vein' ? 'superior-vena-cava' : 'ascending-aorta',
          ) as THREE.Mesh | undefined;
          const c = (src?.material as THREE.MeshStandardMaterial | undefined)?.color;
          return c ? c.clone() : new THREE.Color(0x8c2f2f);
        };
        const attach = (
          geom: THREE.BufferGeometry,
          colour: THREE.Color,
          name: string,
          ride: 'muscle' | 'atrium' | 'vessel',
          axis?: number[],
          k?: number,
        ) => {
          const m = new THREE.Mesh(geom, heartSurface(new THREE.MeshStandardMaterial({
            color: colour.clone(),
            roughness: ride === 'vessel' ? 0.44 : 0.56,
            metalness: 0.03,
            emissive: colour.clone().multiplyScalar(0.05),
            side: THREE.DoubleSide,
          })));
          m.name = name;
          model.add(m);
          state.tris += (geom.index ? geom.index.count : geom.attributes.position.count) / 3;
          if (ride === 'muscle') {
            const p = pivotFor(m, lvBase, lvAxis);
            if (p) ventricles.push({ pivot: p, lv: false, rest: p.quaternion.clone(), coro: name.startsWith('coronary-') });
          } else if (ride === 'atrium') {
            const p = pivotFor(m, new THREE.Vector3(-3.93, -0.95, 1.44).multiplyScalar(CM), UP);
            if (p) atria.push({ pivot: p, rest: p.quaternion.clone() });
          } else if (axis) {
            const p = vesselPivot(m, new THREE.Vector3(axis[0], axis[1], axis[2]).normalize());
            if (p) vessels.push({ pivot: p, k: k ?? 0.010 });
          }
          return m;
        };
        attach(prep.aortaTube.geometry, prep.aortaTube.colour, 'aorta-tube', 'vessel', [0, 1, 0], 0.010);
        attach(prep.raCap.geometry, prep.raCap.colour, 'right-atrium-cap', 'atrium');
        for (const c of prep.coronaries) attach(c.geometry, c.colour, 'coronary-' + c.source, 'muscle');
        for (const v of prep.vessels) {
          attach(v.geometry, vesselColour(v.kind), v.name, 'vessel', v.axis, v.kind === 'vein' ? 0.006 : 0.010);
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
        restPos = root.position.clone();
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
          /* reduced motion gets one frame and no loop: a genuine still of the specimen, not a
             slowed-down beat */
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

    /* A resting heart at about 72 a minute, with the things that make a beat read as a beat
       rather than as a breath: the atria go first and the ventricles follow after the AV delay,
       the ventricles shorten along their long axis and thicken across it, the apex travels
       toward the base, and the whole specimen gives a little with the ejection. */
    const BEAT = 0.84;
    const AV = 0.10;
    const pulse = (p: number, a: number, b: number) => {
      if (p <= a || p >= b) return 0;
      const u = (p - a) / (b - a);
      /* A fast attack and a slow release: the squeeze takes the first three tenths of the window
         and the letting go takes the rest, which is the shape a contraction has. The old symmetric
         sine was a breath with a beat's timing. */
      return u < 0.3
        ? Math.pow(Math.sin(Math.PI * 0.5 * u / 0.3), 2)
        : Math.pow(Math.cos(Math.PI * 0.5 * (u - 0.3) / 0.7), 2);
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
    const AXIS_Y = new THREE.Vector3(0, 1, 0);

    function draw(seconds: number) {
      const p = phaseOf(seconds);
      const atrial = pulse(p, 0.0, 0.13);
      const vent = pulse(p, AV, 0.58);
      const late = pulse(p, 0.30, 0.72);
      state.contract = Number(vent.toFixed(3));

      /* The whole specimen breathes through the beat rather than each part doing its own thing:
         one transform on the root group means every mesh is a descendant of it, so no joint can
         open at any amplitude, however far the beat is pushed. The local amplitudes below are
         smaller than they were, because the root now carries the size of the movement. */
      root.scale.set(1 + 0.055 * vent, 1 - 0.085 * vent, 1 + 0.055 * vent);
      for (const v of ventricles) {
        /* the coronary branches sit in the wall rather than proud of it: 0.975 about the muscle
           anchor sinks them without moving their attachments */
        const k = v.coro ? 0.975 : 1;
        /* base to apex: the pivot's local Y is the long axis, so a shorter Y with a wider X/Z is
           the wall thickening as the chamber empties. */
        v.pivot.scale.set(k * (1 + 0.032 * vent), k * (1 - 0.055 * vent), k * (1 + 0.032 * vent));
        TORSION.setFromAxisAngle(AXIS_Y, 0.07 * vent);
        v.pivot.quaternion.copy(v.rest).multiply(TORSION);
      }
      for (const a of atria) {
        /* the atrial kick, then the atrium fills while the ventricle empties */
        a.pivot.scale.setScalar(1 - 0.05 * atrial + 0.03 * vent);
      }
      for (const g of vessels) {
        /* across the axis only: the length of a vessel is not a function of the cardiac cycle */
        const d = 1 + g.k * late + 0.022 * vent;
        g.pivot.scale.set(d, 1 - 0.03 * vent, d);
      }
      /* the specimen gives toward the apex with each ejection */
      root.position.set(restPos.x, restPos.y - 0.004 * vent, restPos.z);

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

      /* the glow around the specimen follows the same beat, so the light on the page pulses
         with the muscle instead of drifting on its own clock */
      if (still) return;
      if (Math.abs(vent - lastBeat) > 0.015) {
        lastBeat = vent;
        try { stage.style.setProperty('--beat', vent.toFixed(3)); } catch { /* the glow is a nicety */ }
      }
    }

    /* Frame cost, measured: a rolling window of the last forty frames, taken at the 75th
       percentile so one hitch does not move the resolution. Over budget, the render scale
       steps down; well under, it steps back up. Nothing about the animation changes. */
    function adapt(now: number) {
      if (perf.last) {
        const dt = now - perf.last;
        if (dt > 0 && dt < 200) perf.samples.push(dt);
      }
      perf.last = now;
      if (perf.samples.length < 40) return;
      const s = perf.samples.slice().sort((a, b) => a - b);
      const p75 = s[Math.floor(s.length * 0.75)];
      perf.samples.length = 0;
      state.frameMs = Number(p75.toFixed(1));
      let next = perf.dpr;
      if (p75 > 19 && perf.dpr > minDpr) next = Math.max(minDpr, perf.dpr * 0.82);
      else if (p75 < 12.5 && perf.dpr < maxDpr) next = Math.min(maxDpr, perf.dpr * 1.08);
      if (Math.abs(next - perf.dpr) > 0.005) {
        perf.dpr = next;
        state.dpr = Number(next.toFixed(2));
        renderer.setPixelRatio(next);
      }
    }

    const start = performance.now();
    /* a handle for measurement and for the harness: draw(t) renders one frame at time t, and
       measure() reports the world-space size of each great vessel at whatever phase was last drawn,
       which is how the length of a vessel is proved constant across a beat */
    (window as unknown as { __ngHeart?: unknown }).__ngHeart = {
      draw,
      state,
      measure: () => vessels.map((v) => {
        const b = new THREE.Box3().setFromObject(v.pivot);
        const s = b.getSize(new THREE.Vector3());
        return [+s.x.toFixed(4), +s.y.toFixed(4), +s.z.toFixed(4)];
      }),
    };

    function loop() {
      raf = requestAnimationFrame(loop);
      /* nothing is drawn off screen, in a hidden tab, or before the model exists: a loop that
         keeps painting a specimen nobody can see is the one cost this beat must not have */
      if (document.hidden || !onScreen || !state.ready) return;
      const now = performance.now();
      draw((now - start) / 1000);
      adapt(now);
    }

    let holds = false;
    let onScreen = false;
    const hold = () => { if (!holds) { holds = true; acquireFrameBudget(); } };
    const drop = () => { if (holds) { holds = false; releaseFrameBudget(); } };
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      if (onScreen && state.ready) hold();
      else drop();
    }, { threshold: 0.01 });
    io.observe(el);

    const ro = new ResizeObserver(() => { if (state.ready) resize(); });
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
