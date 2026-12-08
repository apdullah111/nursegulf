import { DENSITY, Density } from './settings';

export type Tier = 0 | 1 | 2;

let webglProbe: boolean | null = null;

export function webglAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  /* One probe per page, and the throwaway context is released immediately: creating a real
     context is the expensive half of this check, so it is never paid twice and never kept. */
  if (webglProbe !== null) return webglProbe;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    webglProbe = Boolean(gl);
    if (gl) {
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
    return webglProbe;
  } catch {
    webglProbe = false;
    return false;
  }
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** detect, do not assume: cores, device memory, coarse pointer, then a frame-time probe in the engine */
export function detectTier(): Tier {
  if (typeof navigator === 'undefined') return 2;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (coarse) return cores >= 8 && mem >= 6 ? 1 : 2;
  if (cores >= 8 && mem >= 8) return 0;
  if (cores >= 4 && mem >= 4) return 1;
  return 2;
}

export const densityFor = (tier: Tier): Density => DENSITY[Math.min(2, Math.max(0, tier))];

/** the desired motion state, resolved once and always a boolean: missing means on */
export function resolveMotion(explicit?: boolean): boolean {
  if (explicit === true) return true;
  if (explicit === false) return false;
  try {
    const stored = localStorage.getItem('nursegulf.motion');
    if (stored === 'off') return false;
    if (stored === 'on') return true;
  } catch { /* storage blocked */ }
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  } catch { /* no matchMedia */ }
  return true;
}
