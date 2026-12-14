/**
 * paper-field.ts — the site-wide backdrop, drawn by a published shader library.
 *
 * The drawing is not ours. It is Paper Shaders, @paper-design/shaders 0.0.84, Apache-2.0:
 *   licence read at https://github.com/paper-design/shaders/blob/main/LICENSE (14 December 2026),
 *   the same text ships in the package as node_modules/@paper-design/shaders/LICENSE, and the
 *   package's own README states commercial use without visible attribution.
 * The visual is that package's MeshGradient fragment shader: a flowing field of colour spots
 * distorted by organic noise. This module supplies only what the library has no opinion on:
 *
 *   1. the palette — the site's dark teal, not the library's default violet;
 *   2. the budget — the canvas renders at a capped pixel count, not at device resolution, and
 *      drops one step further if the first second of frames comes back slow;
 *   3. the stop rule — after `settleAfter` the shader is frozen (speed 0, the library cancels its
 *      own rAF) and a compositor-only CSS drift carries the motion, so a settled page costs no GPU
 *      time at all. This is the same lifecycle the hand-written field had, kept because it is what
 *      makes a full-screen shader affordable on a phone;
 *   4. reduced motion — one still frame and no loop, ever;
 *   5. the fallback — no WebGL2 means no canvas is created, and the poster painted by index.html
 *      with the first paint simply stays.
 *
 * Replaced: src/bg/living-background.js (805 lines of our own GLSL). It is still in the tree and no
 * longer imported; it can be deleted once this has been served and checked.
 */
import {
  ShaderMount,
  meshGradientFragmentShader,
  getShaderColorFromString,
  ShaderFitOptions,
  defaultObjectSizing,
} from '@paper-design/shaders';

export type FieldMood = 'hero' | 'section' | 'sectionDeep';

type MoodSpec = {
  colors: string[];
  distortion: number;
  swirl: number;
  grainMixer: number;
  grainOverlay: number;
};

/* Dark, low-chroma teals: the field is a background and never a light source, so every colour
   stays under the luma the site's text assumes. The three moods are the same family at three
   strengths, which is what the old shader's variants did. */
const MOODS: Record<FieldMood, MoodSpec> = {
  hero: {
    colors: ['#0a2f33', '#115e59', '#07262c', '#0d4a4e'],
    distortion: 0.92,
    swirl: 0.28,
    grainMixer: 0.1,
    grainOverlay: 0.06,
  },
  section: {
    colors: ['#08262a', '#0f514d', '#061e24', '#0b3d42'],
    distortion: 0.85,
    swirl: 0.22,
    grainMixer: 0.1,
    grainOverlay: 0.05,
  },
  sectionDeep: {
    colors: ['#093033', '#126460', '#06222a', '#0d444a'],
    distortion: 0.95,
    swirl: 0.3,
    grainMixer: 0.1,
    grainOverlay: 0.07,
  },
};

export type FieldOptions = {
  mood?: FieldMood;
  /** seconds of animation before the field freezes. 0 keeps it running. */
  settleAfter?: number;
  /** compositor drift once frozen */
  drift?: boolean;
  /** start frozen: one still frame, no loop (prefers-reduced-motion) */
  still?: boolean;
  /** cap on rendered pixels; the whole performance budget lives here */
  maxPixelCount?: number;
  speed?: number;
  /** drop the pixel cap once if the first frames are slow */
  adapt?: boolean;
};

export type FieldStats = {
  mood: FieldMood;
  running: boolean;
  settled: boolean;
  still: boolean;
  fallback: boolean;
  error: string | null;
  internal: string;
  dpr: number;
  maxPixelCount: number;
  adapted: boolean;
  renderer: string;
  contexts: { created: number; destroyed: number; live: number };
};

export type FieldHandle = {
  el: HTMLElement;
  canvas: HTMLCanvasElement | null;
  stats: () => FieldStats;
  setMood: (mood: FieldMood) => void;
  setTime: (seconds: number) => void;
  destroy: () => void;
};

const CONTEXTS = { created: 0, destroyed: 0 };

/* Measured, not guessed: in the only rasteriser available here (Chrome's SwiftShader software
   renderer) the shader costs about 0.1 us per rendered pixel per frame, and 130k pixels is the
   largest phone buffer that stays inside a 16.7 ms frame there. 360k is the same measurement for
   desktop width. A gradient has no fine detail to lose at those sizes; a phone GPU renders either
   in a fraction of a millisecond, but that number is not measured here (see docs/paper-field.md). */
const MOBILE_PIXELS = 130_000;
const DESKTOP_PIXELS = 360_000;

function uniformsFor(m: MoodSpec) {
  return {
    u_colors: m.colors.map(getShaderColorFromString),
    u_colorsCount: m.colors.length,
    u_distortion: m.distortion,
    u_swirl: m.swirl,
    u_grainMixer: m.grainMixer,
    u_grainOverlay: m.grainOverlay,
    u_fit: ShaderFitOptions.cover,
    u_scale: defaultObjectSizing.scale,
    u_rotation: defaultObjectSizing.rotation,
    u_originX: defaultObjectSizing.originX,
    u_originY: defaultObjectSizing.originY,
    u_offsetX: defaultObjectSizing.offsetX,
    u_offsetY: defaultObjectSizing.offsetY,
    u_worldWidth: defaultObjectSizing.worldWidth,
    u_worldHeight: defaultObjectSizing.worldHeight,
  };
}

export function createPaperField(host: HTMLElement, options: FieldOptions = {}): FieldHandle {
  const mood: FieldMood = options.mood && MOODS[options.mood] ? options.mood : 'section';
  const settleAfter = options.settleAfter ?? 6.4;
  const drift = options.drift !== false;
  const still = options.still === true;
  const adapt = options.adapt !== false;
  const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 0.95;
  let maxPixelCount = options.maxPixelCount ?? (narrow ? MOBILE_PIXELS : DESKTOP_PIXELS);

  const state = {
    mood,
    running: !still,
    settled: still,
    still,
    fallback: false,
    error: null as string | null,
    adapted: false,
    renderer: '',
  };

  host.classList.add('ng-bg');
  host.setAttribute('data-ng-bg', mood);

  /* The poster index.html paints is the field's own still frame. The canvas replaces it only once
     it is actually drawing, never when the element merely exists. */
  const poster = document.getElementById('ng-poster');
  const goLive = () => {
    host.classList.add('ng-bg-live');
    host.setAttribute('data-ng-bg-live', String(Math.round(performance.now())));
    if (!poster) return;
    poster.classList.add('ng-poster-out');
    window.setTimeout(() => { if (poster.parentNode) poster.parentNode.removeChild(poster); }, 800);
  };

  let mount: ShaderMount | null = null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    mount = new ShaderMount(
      host,
      meshGradientFragmentShader,
      uniformsFor(MOODS[mood]),
      {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
      },
      still ? 0 : (options.speed ?? 0.55),
      0,
      1,
      maxPixelCount,
    );
    canvas = mount.canvasElement;
    CONTEXTS.created += 1;
    canvas.setAttribute('aria-hidden', 'true');
    /* behind the content, never in front of a tap: the host already ignores pointer events, and
       so does the canvas, so nothing about the field can swallow a click even where it overhangs */
    canvas.style.pointerEvents = 'none';
    try {
      const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        state.renderer = String(
          (dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '',
        );
      }
    } catch { /* the renderer name is a diagnostic, not a requirement */ }
    goLive();
  } catch (err) {
    state.fallback = true;
    state.error = String((err as Error)?.message || err);
    state.running = false;
    /* a half-created mount can leave its canvas behind; the poster is the fallback */
    if (host.querySelector('canvas')) host.querySelector('canvas')!.remove();
    host.classList.add('ng-bg-fallback');
    return {
      el: host,
      canvas: null,
      stats: () => statsOf(),
      setMood: () => {},
      setTime: () => {},
      destroy: () => {},
    };
  }

  const statsOf = (): FieldStats => ({
    mood: state.mood,
    running: state.running,
    settled: state.settled,
    still: state.still,
    fallback: state.fallback,
    error: state.error,
    internal: canvas ? `${canvas.width}x${canvas.height}` : '0x0',
    dpr: canvas ? +(canvas.width / Math.max(1, host.clientWidth)).toFixed(3) : 0,
    maxPixelCount,
    adapted: state.adapted,
    renderer: state.renderer,
    contexts: { ...CONTEXTS, live: CONTEXTS.created - CONTEXTS.destroyed },
  });

  /* ---- stop rule -------------------------------------------------------- */
  let settleTimer = 0;
  const freeze = () => {
    state.running = false;
    state.settled = true;
    mount?.setSpeed(0);
    if (drift && !state.still) host.classList.add('ng-bg-drift');
  };
  if (state.still) {
    mount.setSpeed(0);
  } else if (settleAfter > 0) {
    settleTimer = window.setTimeout(freeze, settleAfter * 1000);
  }

  /* ---- one-step adaptation --------------------------------------------- */
  /* A field that janks is worse than no field, so if the first second comes back slow the pixel
     cap drops once and stays down. Measured, not assumed: this only fires on real frame times. */
  if (adapt && !state.still) {
    const samples: number[] = [];
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      samples.push(now - last);
      last = now;
      if (samples.length < 45) { raf = requestAnimationFrame(tick); return; }
      const sorted = samples.slice(6).sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] || 0;
      if (median > 24) {
        maxPixelCount = Math.round(maxPixelCount * 0.55);
        mount?.setMaxPixelCount(maxPixelCount);
        state.adapted = true;
      }
    };
    raf = requestAnimationFrame(tick);
    window.setTimeout(() => { if (raf) cancelAnimationFrame(raf); }, 4000);
  }

  const handle: FieldHandle = {
    el: host,
    canvas,
    stats: statsOf,
    setMood: (next: FieldMood) => {
      if (!MOODS[next]) return;
      state.mood = next;
      host.setAttribute('data-ng-bg', next);
      mount?.setUniforms(uniformsFor(MOODS[next]));
    },
    /* deterministic stills for a harness: freeze the clock at t seconds */
    setTime: (seconds: number) => {
      if (settleTimer) { clearTimeout(settleTimer); settleTimer = 0; }
      host.classList.remove('ng-bg-drift');
      state.running = false;
      state.settled = true;
      mount?.setSpeed(0);
      mount?.setFrame(Math.max(0, seconds) * 1000);
    },
    destroy: () => {
      if (settleTimer) clearTimeout(settleTimer);
      host.classList.remove('ng-bg-drift');
      host.classList.remove('ng-bg-live');
      try { mount?.dispose(); } catch { /* nothing left to release */ }
      if (canvas && canvas.parentNode === host) host.removeChild(canvas);
      mount = null;
      canvas = null;
      CONTEXTS.destroyed += 1;
    },
  };

  return handle;
}

export default createPaperField;
