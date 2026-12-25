/**
 * living-background.js
 * NurseGulf's site-wide living background.
 *
 * Dependency-free WebGL (no three, no build step). One quad, one program, one draw call per
 * frame, no per-frame allocation. Mounts into any element, or as a fixed page layer.
 *
 * The visual grammar comes from the accepted hero strand pass and extends it from a hero
 * decoration into a lit place: the strands are now fibres sitting inside a deep volume with a
 * single key light, the gap between them carries occlusion, and a large-scale tissue surface
 * catches a specular sheen whose normal is taken from screen-space derivatives, so the surface
 * reads as a material that exists rather than a texture applied on top.
 *
 * Like the hero, it stops: after the intro the loop is cancelled, the frame it left is kept and
 * a very slow CSS drift carries the motion on the compositor. A settled background costs no
 * GPU time at all.
 *
 * Usage:
 *   import { createLivingBackground, mountPageBackground } from './living-background.js';
 *   const bg = mountPageBackground({ variant: 'section' });
 *   bg.destroy();
 */

const STYLE_ID = 'ng-bg-style';

const CSS = `
[data-ng-bg]{
  position:fixed; inset:0; z-index:0; pointer-events:none;
  background:transparent; overflow:hidden; contain:strict;
}
[data-ng-bg] canvas{
  position:absolute; left:50%; top:50%;
  width:112%; height:112%;
  transform:translate(-50%,-50%);
  display:block;
  will-change:transform;
  backface-visibility:hidden;
  opacity:0;
  transition:opacity .55s ease;
}
[data-ng-bg].ng-bg-live canvas{ opacity:1; }
[data-ng-bg].ng-bg-paused.ng-bg-drift canvas{ animation-play-state:paused; }
[data-ng-bg].ng-bg-drift canvas{
  animation:ng-bg-drift 150s ease-in-out infinite alternate;
}
@keyframes ng-bg-drift{
  from{ transform:translate(-50%,-50%) translate3d(-2.1%,1.6%,0) scale(1.03); }
  to  { transform:translate(-50%,-50%) translate3d(2.1%,-1.6%,0) scale(1.10); }
}
[data-ng-bg].ng-bg-fallback{
  background:
    radial-gradient(120% 90% at 22% 88%, rgba(29,120,112,.28), rgba(8,30,30,.10) 45%, transparent 72%),
    radial-gradient(90% 70% at 82% 8%, rgba(24,86,96,.22), transparent 70%),
    #050d0e;
}
@media (prefers-reduced-motion: reduce){
  [data-ng-bg].ng-bg-drift canvas{ animation:none; }
  [data-ng-bg] canvas{ transition:none; }
}
`;

const VERT_BODY = `
void main(){
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;
const VERT_100 = 'attribute vec2 aPos;\nvarying vec2 vUv;\n' + VERT_BODY;
const VERT_300 = '#version 300 es\nin vec2 aPos;\nout vec2 vUv;\n' + VERT_BODY;

/* The fragment pass. Three stacked layers inside one evaluation:
 *   1. the place    - a slow deep volume lit by one lamp, this is the page's ground
 *   2. the tissue   - a large-scale surface whose normal comes from derivatives of the same
 *                     noise that lights it, so it reads as a wet, lit membrane
 *   3. the fibres   - the hero's grammar: warped diagonal bundles, three depth layers, a lit
 *                     flank and a shadowed one, plus inter-fibre occlusion and a travelling
 *                     sheen along the bundle
 */
const FRAG_BODY = `
uniform vec2  uRes;
uniform float uTime;
uniform float uIntro;
uniform float uMobile;
uniform float uLite;
uniform float uCalm;
uniform float uDensity;
uniform float uSpeed;
uniform float uThick;
uniform float uCeil;
uniform vec2  uSeed;
uniform vec3  uBase;
uniform vec3  uKeyCol;
uniform vec3  uNearCol;
uniform vec3  uMidCol;
uniform vec3  uFarCol;

float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p){
  return 0.66 * vnoise(p) + 0.34 * vnoise(p * 2.07 + 7.3);
}

float fbm3(vec2 p){
  float v = 0.0;
  float a = 0.58;
  for (int i = 0; i < 3; i++){
    v += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

void main(){
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime * uSpeed;
  float intro = uIntro;

  /* ---------------- 1. the place ---------------- */
  /* one key light, upper left, with a soft pool and a slow breath: this is what makes the page
     read as lit rather than filled */
  vec2 lp = (uv - vec2(0.14, 1.02)) * vec2(aspect, 1.0);
  float lamp = exp(-dot(lp, lp) * 0.62);
  lamp *= 0.93 + 0.07 * sin(t * 0.085);
  /* a broad rake across the whole frame: the light does not stop at the pool, it falls away to
     the lower right, which is what makes the frame read as one lit surface */
  float fall = 0.42 + 0.58 * smoothstep(1.25, -0.20, uv.x * 0.70 - uv.y * 0.60);
  float key = lamp * 0.50 + fall * 0.72;

  vec2 q1 = p * 0.82 + vec2(t * 0.0062, -t * 0.0044) + uSeed;
  float vol = fbm2(q1);

  vec3 col = uBase * (0.46 + 0.80 * vol) * (0.62 + 0.62 * key);
  col += uKeyCol * 0.032 * key * (0.26 + vol);
  /* a cool bounce low right so the far side of the frame is lit rather than dead */
  vec2 bp = (uv - vec2(0.88, 0.00)) * vec2(aspect, 1.0);
  col += vec3(0.045, 0.085, 0.120) * exp(-dot(bp, bp) * 1.9) * 0.55;

  /* ---------------- 2. the tissue ---------------- */
  /* the warp that bends the fibres doubles as a height field. Its screen-space gradient is the
     surface normal, so a broad specular sweeps across the sheet as the volume drifts. */
  float w1;
  vec2 q2 = p * 1.10 + vec2(0.0, t * 0.016) + uSeed * 1.7;
  if (uLite > 0.5) w1 = fbm2(q2); else w1 = fbm3(q2);
  float w2 = vnoise(p * 2.45 - vec2(t * 0.011, 5.2));

  #ifdef NG_DERIV
    float hgt = vol * 0.85 + (w1 - 0.48) * 1.35;
    vec2 g = vec2(dFdx(hgt), dFdy(hgt)) * uRes;
    vec3 nrm = normalize(vec3(-g * 0.34, 1.0));
    vec3 Ld = normalize(vec3(-0.42, 0.52, 0.74));
    float diff = max(0.0, dot(nrm, Ld));
    float sh = max(0.0, dot(nrm, normalize(Ld + vec3(0.0, 0.0, 1.0))));
    float sh2 = sh * sh;
    float sh4 = sh2 * sh2;
    float sh8 = sh4 * sh4;
    float sh16 = sh8 * sh8;
    float tspec = sh16 * sh8 * sh2;
    /* the folds themselves: a lit crest and an occluded valley, broad enough to read as material
       rather than as texture */
    float fold = smoothstep(0.34, 0.92, hgt);
    col += uKeyCol * (diff * 0.052 + tspec * 0.072 + fold * 0.046) * (0.40 + 0.60 * key);
  #endif

  /* ---------------- 3. the fibres ---------------- */
  /* the accepted hero grammar: an axis 25 degrees off vertical, two-scale warp so bundles bend
     and converge, three depth layers seeded by the bundle's own hash */
  vec2 dir = vec2(0.4226, 0.9063);
  vec2 perp = vec2(0.9063, -0.4226);
  vec2 q = p + perp * (t * 0.0135);

  float bend = (w1 - 0.5) * 2.55 + (w2 - 0.5) * 0.85;
  float s = dot(q, dir) * uDensity + bend * 1.75;
  float id = floor(s);
  float f = fract(s) - 0.5;

  float h = hash21(vec2(id, 3.7));
  float near = step(h, 0.24);
  float far = step(0.62, h);
  float mid = 1.0 - near - far;

  float tvar = hash21(vec2(id, 9.1));
  float thick = near * mix(0.058, 0.148, tvar) + mid * mix(0.036, 0.088, tvar) + far * mix(0.018, 0.046, tvar);
  thick *= uThick * mix(0.74, 1.0, intro);

  float d = abs(f) / max(0.001, thick);
  /* a soft-shouldered core with a wide halo: a bundle lit from one side has a diffuse falloff,
     not a wire edge */
  float core = 1.0 - smoothstep(0.02, 1.25, d);
  float halo = (1.0 - smoothstep(0.0, 2.8, d)) * 0.22;

  /* one raking direction, upper left: a lit flank and the shadow that gives the bundle a side */
  float flank = clamp(-f / max(0.001, thick), -1.0, 1.0);
  float shade = mix(0.07, 1.0, smoothstep(-1.0, 0.30, flank));
  float sp = max(0.0, 1.0 - abs(flank + 0.55));
  float sp2 = sp * sp;
  float sp4 = sp2 * sp2;
  float spec = sp4 * sp * mix(0.10, 0.46, near);

  /* the gap between bundles is occluded by the ones on either side: the depth the flat hero pass
     did not have */
  float gap = smoothstep(0.80, 1.55, d);
  float ao = mix(1.0, 0.40, gap);

  /* each bundle fades along its own length, so the field never reads as lines ruled edge to
     edge: a filament is bright where it catches the light and gone where it does not */
  float lenf = 0.18 + 0.82 * vnoise(vec2(s * 0.085, hash21(vec2(id, 7.7)) * 17.0) + vec2(t * 0.012, 0.0));
  lenf = lenf * lenf;

  float c2 = core * core;
  float sheen = c2 * core * lenf * mix(0.14, 0.40, near);

  float layerLum = near * 1.0 + mid * 0.62 + far * 0.32;
  float lum = (core * (shade + spec) * 0.85 + halo * 0.5) * layerLum * ao * lenf;
  lum += sheen * layerLum;

  vec3 fcol = uNearCol * near + uMidCol * mid + uFarCol * far;
  col += fcol * lum * (0.55 + 0.85 * key);

  /* connective tissue: a sparse cross weave that only shows between the main bundles, so the
     field reads as one material rather than a set of parallel lines */
  if (uLite < 0.5) {
    vec2 dir2 = vec2(-0.8910, 0.4540);
    float s2 = dot(q, dir2) * (uDensity * 0.52) + bend * 1.05;
    float f2 = fract(s2) - 0.5;
    float id2 = floor(s2);
    float thick2 = mix(0.020, 0.042, hash21(vec2(id2, 21.7)));
    float core2 = 1.0 - smoothstep(0.15, 1.0, abs(f2) / thick2);
    float gate = smoothstep(0.55, 0.95, hash21(vec2(id2, 13.1)));
    float weave = core2 * gate * smoothstep(0.35, 1.1, d) * mix(0.10, 0.26, hash21(vec2(id2, 31.3)));
    col += uMidCol * weave * (0.55 + 0.7 * lamp);
  }

  /* ---------------- framing: mask, vignette, dither ---------------- */
  float mask = 1.0;
  if (uMobile > 0.5) {
    /* on a phone the field lives around the content and never in it */
    float around = max(smoothstep(0.58, 0.76, uv.y), 1.0 - smoothstep(0.10, 0.24, uv.y));
    mask = mix(0.18, 1.0, around) * 1.30;
  } else if (uCalm > 0.5) {
    /* a content page: the reading column is a shadow, the margins are where the field lives */
    float incol = 1.0 - smoothstep(0.14, 0.52, abs(uv.x - 0.5));
    mask = mix(0.34, 1.0, 1.0 - incol) * 1.05;
    mask *= mix(0.70, 1.0, smoothstep(0.0, 0.34, uv.y));
  } else {
    /* the copy owns the left half, so the field lifts to the right and never sits at full
       strength behind the headline */
    mask = mix(0.20, 1.0, smoothstep(0.14, 0.62, uv.x)) * 1.05;
  }
  mask *= smoothstep(0.0, 0.10, uv.y) * (1.0 - smoothstep(0.92, 1.0, uv.y));

  float vig = smoothstep(1.28, 0.22, length((uv - 0.5) * vec2(aspect * 0.82, 1.0)));
  mask *= mix(0.72, 1.0, vig);

  col *= mask * intro;

  /* text safety: the field is a background and never a light source. Anything above the ceiling
     is pulled down with its hue kept, so a lit filament can still read as bright without ever
     out-brightening a word set on top of it. */
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  if (luma > uCeil) col *= uCeil / luma;

  /* filmic rolloff keeps a lit flank from clipping to white */
  col = col / (1.0 + max(col, vec3(0.0)) * 0.55);

  /* sub-LSB dither: kills banding in the deep gradient without reading as grain */
  col += (hash21(uv * uRes) - 0.5) * 0.0032;

  OUT_COLOR = vec4(max(col, 0.0), 1.0);
}
`;

const VARIANTS = {
  hero: {
    density: 12.0,
    calm: 0.0,
    thick: 1.0,
    ceil: 0.30,
    palette: {
      base: [0.020, 0.058, 0.058],
      key: [0.16, 0.52, 0.50],
      near: [0.14, 0.64, 0.60],
      mid: [0.10, 0.46, 0.50],
      far: [0.06, 0.24, 0.40],
    },
  },
  section: {
    density: 10.0,
    calm: 1.0,
    thick: 1.05,
    ceil: 0.21,
    palette: {
      base: [0.019, 0.052, 0.053],
      key: [0.14, 0.44, 0.44],
      near: [0.12, 0.56, 0.54],
      mid: [0.09, 0.40, 0.44],
      far: [0.05, 0.22, 0.36],
    },
  },
  /* The same grammar, one step louder: the strands should read as a material behind
     headings and in the gutters on the content pages, without becoming texture behind
     body copy. The home hero keeps `section` at the values that were approved. */
  sectionDeep: {
    density: 10.5,
    calm: 1.0,
    thick: 1.05,
    ceil: 0.24,
    palette: {
      base: [0.019, 0.052, 0.053],
      key: [0.14, 0.44, 0.44],
      near: [0.12, 0.56, 0.54],
      mid: [0.09, 0.40, 0.44],
      far: [0.05, 0.22, 0.36],
    },
  },
};

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

const GL_STATS = { created: 0, destroyed: 0 };

export function createLivingBackground(host, options = {}) {
  const variant = VARIANTS[options.variant] ? options.variant : 'section';
  const v = VARIANTS[variant];
  const opts = {
    density: options.density ?? v.density,
    speed: options.speed ?? 1,
    calm: options.calm ?? v.calm,
    thick: options.thick ?? v.thick,
    ceil: options.ceil ?? v.ceil,
    seed: options.seed ?? 0,
    settleAfter: options.settleAfter ?? 6.4,
    drift: options.drift !== false,
    adapt: options.adapt !== false,
    minScale: options.minScale ?? 0.34,
    respectReducedMotion: options.respectReducedMotion !== false,
    internalScale: { desktop: 0.45, mobile: 0.40, ...(options.internalScale || {}) },
    dprCap: { desktop: 1.5, mobile: 2.0, ...(options.dprCap || {}) },
    palette: { ...v.palette, ...(options.palette || {}) },
    onReady: options.onReady || null,
    onStats: options.onStats || null,
  };

  injectStyle();

  const el = host;
  const state = {
    mounted: true,
    ready: false,
    variant,
    frames: 0,
    draws: 0,
    settled: false,
    running: false,
    reduced: false,
    internalW: 0,
    internalH: 0,
    dpr: 0,
    time: 0,
    renderer: '',
    contextLost: false,
    fallback: false,
  };

  if (!el) {
    state.fallback = true;
    return makeHandle(null, state, opts, null, null);
  }

  el.classList.add('ng-bg');
  if (!el.hasAttribute('data-ng-bg')) el.setAttribute('data-ng-bg', variant);

  /* The poster is the field's own still frame, painted by index.html with the first paint. The
     live canvas replaces it only once it is drawing something lit, never when the element exists:
     a poster that is swapped for a black canvas is worse than no poster at all. */
  const poster = document.getElementById('ng-poster');
  let live = false;
  const goLive = () => {
    if (live) return;
    live = true;
    el.classList.add('ng-bg-live');
    el.setAttribute('data-ng-bg-live', String(Math.round(performance.now())));
    if (!poster) return;
    poster.classList.add('ng-poster-out');
    window.setTimeout(() => { if (poster.parentNode) poster.parentNode.removeChild(poster); }, 800);
  };

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:50%;top:50%;width:112%;height:112%;transform:translate(-50%,-50%);display:block';

  const glOpts = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
    desynchronized: false,
  };
  let gl = canvas.getContext('webgl2', glOpts);
  const isGL2 = !!gl;
  if (!gl) gl = canvas.getContext('webgl', glOpts);

  if (!gl) {
    el.classList.add('ng-bg-fallback');
    el.style.background = 'transparent'; /* the poster stays: it is the fallback */
    state.fallback = true;
    state.ready = true;
    if (opts.onReady) opts.onReady(state);
    return makeHandle(null, state, opts, null, null);
  }

  GL_STATS.created += 1;
  state.renderer = String(gl.getParameter(gl.RENDERER) || '');

  /* GLSL ES 3.00 on WebGL2 (derivatives are core there); GLSL ES 1.00 plus the derivatives
     extension on WebGL1, and without it the surface layer falls back to the flat base. */
  const hasDerivExt = isGL2 || !!gl.getExtension('OES_standard_derivatives');
  const HEAD_100 = 'precision highp float;\nvarying vec2 vUv;\n#define OUT_COLOR gl_FragColor\n';
  const HEAD_100_D = '#extension GL_OES_standard_derivatives : enable\nprecision highp float;\nvarying vec2 vUv;\n#define OUT_COLOR gl_FragColor\n#define NG_DERIV 1\n';
  const HEAD_300 = '#version 300 es\nprecision highp float;\nin vec2 vUv;\nout vec4 ngOut;\n#define OUT_COLOR ngOut\n#define NG_DERIV 1\n';
  const vertSrc = isGL2 ? VERT_300 : VERT_100;
  const fragSrc = isGL2 ? HEAD_300 + FRAG_BODY : (hasDerivExt ? HEAD_100_D : HEAD_100) + FRAG_BODY;

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('ng-bg shader: ' + log);
    }
    return sh;
  };


  let program = null;
  try {
    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('ng-bg link: ' + gl.getProgramInfoLog(program));
    }
  } catch (err) {
    el.classList.add('ng-bg-fallback');
    state.fallback = true;
    state.ready = true;
    state.error = String(err && err.message ? err.message : err);
    if (program) gl.deleteProgram(program);
    const lose0 = gl.getExtension('WEBGL_lose_context');
    if (lose0) lose0.loseContext();
    GL_STATS.destroyed += 1;
    if (opts.onReady) opts.onReady(state);
    return makeHandle(null, state, opts, null, null);
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(program, 'aPos');
  const U = {
    res: gl.getUniformLocation(program, 'uRes'),
    time: gl.getUniformLocation(program, 'uTime'),
    intro: gl.getUniformLocation(program, 'uIntro'),
    mobile: gl.getUniformLocation(program, 'uMobile'),
    calm: gl.getUniformLocation(program, 'uCalm'),
    density: gl.getUniformLocation(program, 'uDensity'),
    speed: gl.getUniformLocation(program, 'uSpeed'),
    thick: gl.getUniformLocation(program, 'uThick'),
    ceil: gl.getUniformLocation(program, 'uCeil'),
    seed: gl.getUniformLocation(program, 'uSeed'),
    base: gl.getUniformLocation(program, 'uBase'),
    key: gl.getUniformLocation(program, 'uKeyCol'),
    near: gl.getUniformLocation(program, 'uNearCol'),
    mid: gl.getUniformLocation(program, 'uMidCol'),
    far: gl.getUniformLocation(program, 'uFarCol'),
  };

  gl.useProgram(program);
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);

  const pal = opts.palette;
  const p3 = (x) => (Array.isArray(x) ? x : hexToRgb(x));
  gl.uniform3f(U.base, ...p3(pal.base));
  gl.uniform3f(U.key, ...p3(pal.key));
  gl.uniform3f(U.near, ...p3(pal.near));
  gl.uniform3f(U.mid, ...p3(pal.mid));
  gl.uniform3f(U.far, ...p3(pal.far));
  gl.uniform2f(U.seed, (opts.seed * 37.1) % 97.3, (opts.seed * 13.7) % 61.1);
  gl.uniform1f(U.calm, opts.calm);
  gl.uniform1f(U.density, opts.density);
  gl.uniform1f(U.speed, opts.speed);
  gl.uniform1f(U.thick, opts.thick);
  gl.uniform1f(U.ceil, opts.ceil);
  gl.uniform1f(U.intro, 0);

  el.appendChild(canvas);

  const media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const still = !!(opts.respectReducedMotion && media && media.matches);
  state.reduced = still;

  let dprApplied = 1;
  let mobile = 0;
  let quality = 1;

  const layout = () => {
    const w = Math.max(1, el.clientWidth || window.innerWidth);
    const h = Math.max(1, el.clientHeight || window.innerHeight);
    const narrow = w / h < 0.95;
    mobile = narrow ? 1 : 0;
    const cap = narrow ? opts.dprCap.mobile : opts.dprCap.desktop;
    const scale = narrow ? opts.internalScale.mobile : opts.internalScale.desktop;
    const baseDpr = Math.min(window.devicePixelRatio || 1, cap) * scale;
    const dpr = baseDpr * quality;
    state.baseDpr = +baseDpr.toFixed(3);
    dprApplied = dpr;
    const bw = Math.max(2, Math.round(w * dpr));
    const bh = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
      gl.viewport(0, 0, bw, bh);
    }
    state.internalW = bw;
    state.internalH = bh;
    state.dpr = +dpr.toFixed(3);
    gl.uniform2f(U.res, bw, bh);
    gl.uniform1f(U.mobile, mobile);
  };

  const draw = (t, intro) => {
    gl.uniform1f(U.time, t);
    gl.uniform1f(U.intro, intro);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    state.frames += 1;
    state.draws = 1;
    state.time = t;
  };

  layout();
  draw(0, 0);

  /* ---- motion lifecycle ---- */
  let raf = 0;
  let last = 0;
  let startedAt = 0;
  let elapsed = 0;
  const settleAfter = Math.max(0.4, opts.settleAfter);

  const settle = () => {
    state.running = false;
    state.settled = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (opts.drift && !still) el.classList.add('ng-bg-drift');
  };

  /* One downward step only: if the first 30 measured frames miss the 60fps budget, the field is
     drawn at a lower internal resolution rather than at a lower frame rate. A soft pass hides
     resolution; a stuttering one does not. */
  let probed = 0;
  let probeSum = 0;
  let adapted = false;
  let second = 0;
  let secondSum = 0;
  let decided = false;

  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    if (!startedAt) { startedAt = now; last = now; }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    elapsed += dt;
    /* The intro is a duration, not a frame count: on a phone that draws four frames a second the
       accumulated step made a 1.6s entrance last sixteen seconds. Wall clock, so it lands when it
       is meant to, and the poster can hand over on time. */
    const intro = Math.min(1, (now - startedAt) / 1600);
    draw(elapsed, intro);
    if (intro >= 1) goLive();

    /* Probes count only once the page has finished loading. On a heavy page the first seconds are
       the page's own work, and measuring them made the field step down - or give up entirely - for
       a cost that was never its own. */
    if (opts.adapt && document.readyState === 'complete') {
      if (!adapted) {
        probed += 1;
        if (probed > 8) probeSum += dt;
        if (probed >= 56) {
          const mean = probeSum / (probed - 8);
          if (mean > 0.0170 && dprApplied > opts.minScale) {
            quality = Math.max(opts.minScale / state.baseDpr, quality * 0.85);
            state.adapted = true;
            layout();
            draw(elapsed, intro);
          }
          adapted = true;
        }
      } else if (!decided) {
        /* after the resolution step, if the device still cannot draw a frame in 24ms it does not
           get to stutter through the intro: the field settles to its still frame right here, at
           the reduced resolution, and the page is smooth from this moment on */
        second += 1;
        if (second > 10) secondSum += dt;
        if (second >= 34) {
          decided = true;
          if (secondSum / (second - 10) > 0.024) {
            state.gaveUp = true;
            settle();
            return;
          }
        }
      }
    }

    if (elapsed >= settleAfter) settle();
  };

  const start = () => {
    if (!state.mounted || state.running || state.settled || still) return;
    state.running = true;
    startedAt = 0;
    last = 0;
    raf = requestAnimationFrame(loop);
  };

  if (still) {
    draw(2.4, 1);
    state.settled = true;
    goLive();
  } else {
    start();
  }

  const onResize = () => {
    layout();
    if (state.settled || still) draw(elapsed || 2.4, 1);
  };

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(onResize);
    ro.observe(el);
  }
  window.addEventListener('resize', onResize);

  const onVisibility = () => {
    el.classList.toggle('ng-bg-paused', !!document.hidden);
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      state.running = false;
    } else if (!state.settled && !still) {
      start();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  const onContextLost = (e) => {
    e.preventDefault();
    state.contextLost = true;
    state.running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  state.ready = true;
  if (opts.onReady) opts.onReady(state);

  const handle = makeHandle(el, state, opts, gl, canvas);

  handle.setMood = (next) => {
    const nv = VARIANTS[next] ? VARIANTS[next] : null;
    if (!nv) return;
    state.variant = next;
    el.setAttribute('data-ng-bg', next);
    gl.useProgram(program);
    gl.uniform3f(U.base, ...p3(nv.palette.base));
    gl.uniform3f(U.key, ...p3(nv.palette.key));
    gl.uniform3f(U.near, ...p3(nv.palette.near));
    gl.uniform3f(U.mid, ...p3(nv.palette.mid));
    gl.uniform3f(U.far, ...p3(nv.palette.far));
    gl.uniform1f(U.calm, nv.calm);
    gl.uniform1f(U.density, nv.density);
    gl.uniform1f(U.thick, nv.thick);
    gl.uniform1f(U.ceil, nv.ceil);
    draw(elapsed || 2.4, 1);
  };

  /* deterministic stills for the harness: set the clock without waiting */
  handle.setTime = (t) => { elapsed = t; draw(t, 1); };
  handle.disableAdapt = () => { adapted = true; };

  handle.destroy = () => {
    if (!state.mounted) return;
    state.mounted = false;
    state.running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (ro) ro.disconnect();
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    el.classList.remove('ng-bg-drift');
    gl.deleteBuffer(buf);
    gl.deleteProgram(program);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    if (canvas.parentNode === el) el.removeChild(canvas);
    GL_STATS.destroyed += 1;
    state.destroyed = true;
  };

  return handle;
}

function makeHandle(el, state, opts, gl, canvas) {
  return {
    el,
    canvas,
    state,
    variant: state.variant,
    stats: () => ({
      variant: state.variant,
      ready: state.ready,
      frames: state.frames,
      draws: state.draws,
      settled: state.settled,
      running: state.running,
      reduced: state.reduced,
      fallback: state.fallback,
      error: state.error || null,
      time: +state.time.toFixed(3),
      internal: state.internalW + 'x' + state.internalH,
      dpr: state.dpr,
      adapted: !!state.adapted,
      gaveUp: !!state.gaveUp,
      renderer: state.renderer,
      contexts: { created: GL_STATS.created, destroyed: GL_STATS.destroyed, live: GL_STATS.created - GL_STATS.destroyed },
    }),
    setMood: () => {},
    setTime: () => {},
    destroy: () => {},
  };
}

/** Mounts the background as a fixed page layer and returns its handle. */
export function mountPageBackground(options = {}) {
  let layer = document.querySelector('[data-ng-bg]');
  if (!layer) {
    layer = document.createElement('div');
    layer.setAttribute('data-ng-bg', options.variant || 'section');
    layer.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(layer, document.body.firstChild);
  }
  return createLivingBackground(layer, options);
}

export const variants = Object.keys(VARIANTS);
export default createLivingBackground;
