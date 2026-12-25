/**
 * Only one WebGL layer draws at a time. The hero heart is the expensive one, so
 * while it is on screen the background scene stops its loop instead of competing
 * with it for the same frame budget.
 */
type Listener = (paused: boolean) => void;
let owners = 0;
const subs = new Set<Listener>();

const emit = () => { const paused = owners > 0; subs.forEach((f) => f(paused)); };

export function acquireFrameBudget() {
  owners += 1;
  if (owners === 1) emit();
}

export function releaseFrameBudget() {
  owners = Math.max(0, owners - 1);
  if (owners === 0) emit();
}

export function subscribeFrameBudget(fn: Listener) {
  subs.add(fn);
  return () => { subs.delete(fn); };
}
