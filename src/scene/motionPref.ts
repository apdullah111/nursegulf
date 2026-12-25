import { useCallback, useState } from 'react';
import { prefersReducedMotion, resolveMotion } from './quality';

const KEY = 'nursegulf.motion';

/** a tiny store: the toggle writes here and the engine subscribes, so no prop path can drop the change */
type Listener = (on: boolean) => void;
const listeners = new Set<Listener>();
let current: boolean | null = null;

export function motionState(): boolean {
  if (current !== null) return current;
  current = resolveMotion(undefined);
  return current;
}

export function setMotionState(on: boolean) {
  current = Boolean(on);
  try { localStorage.setItem(KEY, current ? 'on' : 'off'); } catch { /* blocked */ }
  console.info('[scene] store setMotion desired=' + current);
  listeners.forEach((l) => l(current as boolean));
}

export function subscribeMotion(l: Listener) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** motion is on unless the visitor turned it off, or their system asks for less motion */
export function useMotionPref(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(KEY);
      if (stored === 'off') return false;
      if (stored === 'on') return true;
    } catch {
      /* storage can be blocked; fall through to the system preference */
    }
    return !prefersReducedMotion();
  });
  const set = useCallback((value: boolean) => {
    setOn(value);
    setMotionState(value);
  }, []);
  return [on, set];
}
