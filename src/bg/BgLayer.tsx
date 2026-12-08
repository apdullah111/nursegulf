import { useEffect, useRef } from 'react';
import { createLivingBackground } from './living-background';

/**
 * The site-wide field. One canvas, one draw call, mounted after idle so first paint never waits for
 * it, and torn down on unmount so a route change cannot leave a WebGL context behind.
 */
export function BgLayer({ variant = 'section', lift = false }: { variant?: 'hero' | 'section'; lift?: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<{ setMood?: (v: string) => void } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    /* escape hatch, the same one the hero uses: ?nofield=1 leaves the page exactly as it was */
    if (/(?:^|[?&])nofield=1/.test(window.location.search)) {
      /* the escape hatch leaves the page exactly as it was, poster included */
      document.getElementById('ng-poster')?.remove();
      return;
    }
    let handle: { destroy?: () => void } | null = null;
    try {
      handle = createLivingBackground(host, { variant });
    } catch {
      host.classList.add('ng-bg-fallback');
      return;
    }
    handleRef.current = handle as { setMood?: (v: string) => void };
    (window as unknown as { __ngField?: unknown }).__ngField = handle;
    document.documentElement.classList.add('ngfx-field-live');
    return () => {
      document.documentElement.classList.remove('ngfx-field-live');
      delete (window as unknown as { __ngField?: unknown }).__ngField;
      handleRef.current = null;
      try { handle?.destroy?.(); } catch { /* nothing left to release */ }
    };
  }, [variant]);

  /* One field, two densities: the home hero keeps the approved `section` values, every other
     route carries `sectionDeep`. Switching the mood redraws the still frame in place, so a route
     change costs one draw and never a second WebGL context. */
  useEffect(() => {
    handleRef.current?.setMood?.(lift ? 'sectionDeep' : variant);
  }, [lift, variant]);

  return <div className="ngfx-field" ref={hostRef} aria-hidden />;
}

export default BgLayer;
