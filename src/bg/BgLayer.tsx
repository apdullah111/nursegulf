import { useEffect, useRef } from 'react';
import { createLivingBackground } from './living-background';

/**
 * The site-wide field. One canvas, one draw call, mounted after idle so first paint never waits for
 * it, and torn down on unmount so a route change cannot leave a WebGL context behind.
 */
export function BgLayer({ variant = 'section' }: { variant?: 'hero' | 'section' }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    /* escape hatch, the same one the hero uses: ?nofield=1 leaves the page exactly as it was */
    if (/(?:^|[?&])nofield=1/.test(window.location.search)) return;
    let handle: { destroy?: () => void } | null = null;
    try {
      handle = createLivingBackground(host, { variant });
    } catch {
      host.classList.add('ng-bg-fallback');
      return;
    }
    (window as unknown as { __ngField?: unknown }).__ngField = handle;
    document.documentElement.classList.add('ngfx-field-live');
    return () => {
      document.documentElement.classList.remove('ngfx-field-live');
      delete (window as unknown as { __ngField?: unknown }).__ngField;
      try { handle?.destroy?.(); } catch { /* nothing left to release */ }
    };
  }, [variant]);

  return <div className="ngfx-field" ref={hostRef} aria-hidden />;
}

export default BgLayer;
