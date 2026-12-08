import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { webglAvailable, detectTier, prefersReducedMotion } from '../scene/quality';

/**
 * The hero field: lit fibrous strands, drawn as one full-screen fragment pass.
 *
 * The direction is a body under raking light rather than a constellation: long filaments of
 * varying thickness, each with a bright flank and a dark one, some in focus and some sitting
 * back in the field, drifting sideways slowly enough that you only notice it when you stop
 * reading the headline.
 *
 * How it is built: no geometry and no texture, one quad and one shader. The strand
 * coordinate is a domain-warped axis, so the bands flow instead of ruling straight; the band
 * index seeds the per-strand thickness and brightness; a large slow noise field gives each
 * strand a depth, and depth drives width, contrast and colour, which is the depth of field.
 * That is one draw call and no per-frame work beyond a single time uniform.
 *
 * Like the rest of the page's WebGL it stops: after the intro the loop is cancelled, the frame
 * it left is kept, and a slow CSS drift carries it. A still hero costs no GPU time at all.
 */

type Props = { onReady?: () => void };

const INTRO_S = 6.4;

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uRes;
uniform float uMobile;
uniform float uIntro;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

void main() {
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * aspect, uv.y);

  float t = uTime;
  /* the axis runs 25 degrees off vertical: diagonal strands bend and cross, they do not
     hang in a curtain */
  vec2 dir = vec2(0.4226, 0.9063);
  vec2 perp = vec2(0.9063, -0.4226);
  p += perp * (t * 0.013);

  /* a strong warp, two scales: strands converge and separate instead of staying parallel */
  float w1 = fbm(p * 1.15 + vec2(0.0, t * 0.018));
  float w2 = fbm(p * 2.40 - vec2(t * 0.012, 5.2));
  float bend = (w1 - 0.5) * 2.6 + (w2 - 0.5) * 0.9;

  /* density lives in space, not in the frame: a wide hero shows fewer, thicker strands and
     a phone sees the same field through a narrow window, so more cross it and each is thinner */
  float density = uMobile > 0.5 ? 14.0 : 9.0;
  float s = dot(p, dir) * density + bend * 1.8;
  float id = floor(s);
  float f = fract(s) - 0.5;

  /* three layers, not one gradient: near, mid, far */
  float h = hash(vec2(id, 3.7));
  float near = step(h, 0.30);
  float far = step(0.68, h);
  float mid = 1.0 - near - far;

  float tvar = hash(vec2(id, 9.1));
  float thick = near * mix(0.10, 0.17, tvar) + mid * mix(0.06, 0.10, tvar) + far * mix(0.028, 0.05, tvar);
  if (uMobile > 0.5) thick *= 0.72;

  float d = abs(f) / max(0.001, thick);
  float core = 1.0 - smoothstep(0.10, 1.0, d);

  /* one raking direction, upper left: a lit flank, and the shadow that gives the strand a side */
  float flank = clamp(-f / max(0.001, thick), -1.0, 1.0);
  float shade = mix(0.10, 1.0, smoothstep(-1.0, 0.30, flank));
  float spec = pow(max(0.0, 1.0 - abs(flank + 0.55)), 5.0) * mix(0.25, 0.9, near);

  float layerLum = near * 1.0 + mid * 0.50 + far * 0.24;
  float lum = core * (shade + spec) * layerLum;

  vec3 nearCol = vec3(0.24, 0.92, 0.84);
  vec3 midCol = vec3(0.16, 0.70, 0.72);
  vec3 farCol = vec3(0.10, 0.36, 0.56);
  vec3 col = (nearCol * near + midCol * mid + farCol * far) * lum;

  float mask = 1.0;
  if (uMobile > 0.5) {
    /* on a phone the field lives around the content and never in it: full strength above the
       copy and below the buttons, almost nothing where the lede and the CTAs sit */
    float around = max(smoothstep(0.66, 0.80, uv.y), 1.0 - smoothstep(0.08, 0.20, uv.y));
    mask = mix(0.16, 1.0, around) * 1.26;
  } else {
    mask = mix(0.55, 1.0, smoothstep(0.05, 0.90, uv.x)) * 1.20;
    /* the copy owns its own space: a soft ellipse over the headline and lede, so the field
       is present everywhere except where it would compete with the words */
    float e = length((uv - vec2(0.42, 0.46)) * vec2(1.0, 0.9));
    mask *= mix(0.45, 1.0, smoothstep(0.18, 0.46, e));
  }
  mask *= smoothstep(0.0, 0.12, uv.y) * (1.0 - smoothstep(0.90, 1.0, uv.y));

  gl_FragColor = vec4(col * mask * uIntro, clamp(lum * mask * uIntro, 0.0, 1.0));
}
`;

export function Strands({ onReady }: Props) {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el || !webglAvailable()) return;

    const tier = detectTier();
    const still = prefersReducedMotion();
    let raf = 0;
    let running = false;
    let started = 0;
    let elapsed = 0;
    let last = 0;
    let lastDraw = 0;
    let slowRun = 0;
    let hiddenAt = 0;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
    const narrowNow = () => (el.clientWidth || 1) / Math.max(1, el.clientHeight || 1) < 0.95;
    /* a soft field hides resolution: drawing it below device pixel ratio costs nothing visible */
    /* a soft noise field survives a coarse buffer: on a phone it is drawn at roughly a third
       of the device pixels and upscaled, which is a battery cost before it is a frame cost */
    const dpr = narrowNow() ? 0.55 : tier === 0 ? 1.2 : 1.0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dpr));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const uniforms = {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uMobile: { value: 0 },
      uIntro: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    scene.add(quad);

    const state = { frames: 0, draws: 0, running: false, tier, mode: 'strands' };
    (window as unknown as { __ngStrands?: unknown }).__ngStrands = state;

    const layout = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      uniforms.uRes.value.set(w, h);
      uniforms.uMobile.value = w / Math.max(1, h) < 0.95 ? 1 : 0;
    };
    layout();

    const draw = (t: number) => {
      uniforms.uTime.value = t;
      uniforms.uIntro.value = Math.min(1, t / 1.1);
      renderer.render(scene, camera);
      state.frames += 1;
      state.draws = renderer.info.render.calls;
    };

    const stop = () => {
      running = false;
      state.running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      if (!started) { started = now; last = now; }
      const raw = Math.max(0, (now - last) / 1000);
      const dt = Math.min(0.05, raw);
      last = now;
      elapsed += dt;
      /* 30 fps is plenty for a drift this slow and halves what the layer costs */
      if (now - lastDraw >= 33) { lastDraw = now; draw(elapsed); }
      /* The intro runs on the wall clock. It used to run on `elapsed`, which is clamped per
         frame, so a device drawing at 20 fps took 12.8 seconds to finish a 6.4 second intro
         and the only thing that ended it was a separate twelve-second cap. A device that
         cannot hold the field gets the still frame early: six frames in a row under 12 fps
         and the intro ends here, on the frame it has. */
      slowRun = raw > 0.08 ? slowRun + 1 : 0;
      const wall = (now - started) / 1000;
      if (wall >= INTRO_S || slowRun >= 6) {
        stop();
        el.classList.add('helix-still');
        draw(elapsed);
      }
    };

    const start = () => {
      if (running || still) return;
      running = true;
      state.running = true;
      started = 0;
      raf = requestAnimationFrame(loop);
    };

    /* reduced motion: one frame, and nothing else ever runs */
    if (still) {
      draw(2.4);
      el.classList.add('helix-still');
      state.running = false;
    } else {
      start();
    }

    const onResize = () => {
      layout();
      draw(elapsed);
    };
    window.addEventListener('resize', onResize);

    /* a hidden tab stops the loop instead of ticking a frame callback it will not draw;
       the time spent hidden does not count against the intro */
    const onVisibility = () => {
      if (document.hidden) {
        if (running) { hiddenAt = performance.now(); stop(); }
        return;
      }
      if (!hiddenAt || still || el.classList.contains('helix-still')) return;
      started += performance.now() - hiddenAt;
      hiddenAt = 0;
      slowRun = 0;
      last = performance.now();
      lastDraw = 0;
      running = true;
      state.running = true;
      raf = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', onVisibility);

    /* off-screen it costs nothing */
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((e) => e.isIntersecting);
      if (visible && !still && !el.classList.contains('helix-still')) start();
      else stop();
    }, { threshold: 0.01 });
    io.observe(el);

    onReady?.();

    return () => {
      stop();
      io.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      quad.geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, [onReady]);

  return <div className="hero-helix" ref={host} aria-hidden />;
}

export default Strands;
