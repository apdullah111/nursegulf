import { useEffect, useRef } from 'react';
import { createPaperField, type FieldHandle, type FieldMood } from './paper-field';
import { prefersReducedMotion } from '../scene/quality';

/**
 * The site-wide field. One canvas, one draw call, mounted after idle so first paint never waits for
 * it, and torn down on unmount so a route change cannot leave a WebGL context behind.
 *
 * The drawing is a published shader (Paper Shaders, Apache-2.0) rather than our own GLSL; this
 * component owns only the lifecycle and the device gate. See src/bg/paper-field.ts.
 */
export function BgLayer({ variant = 'section', lift = false }: { variant?: 'hero' | 'section'; lift?: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<FieldHandle | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    /* escape hatch, the same one the hero uses: ?nofield=1 leaves the page exactly as it was */
    if (/(?:^|[?&])nofield=1/.test(window.location.search)) {
      /* the escape hatch leaves the page exactly as it was, poster included */
      document.getElementById('ng-poster')?.remove();
      return;
    }
    /* The field is a WebGL surface, and it is the most expensive single thing the site asks a
       weak device to do: measured on a throttled phone it is the whole of the page's blocking
       time, and what it buys is a background. So it is gated on the site's own device tier - the
       one the 3D scene already uses - and on reduced motion, which until now stopped the loop but
       still paid for the context and the first frame.

       The lowest tier and reduced motion create nothing at all. The poster index.html paints with
       the first paint stays where it is: it is the field's own still frame, preloaded and already
       on screen, so the page keeps the artwork and gives up only the drift. `data-ng-field` on
       <html> says which of the two happened, so a check can tell without guessing. */
    /* The scene's tier is tuned for a 3D heart in the foreground; the field is a background, so it
       gets a narrower rule and stays on any phone that is not actually weak. Safari never reports
       deviceMemory, and treating that silence as 1 GB would have taken the field off every iPhone. */
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    const cores = navigator.hardwareConcurrency || 8;
    const saveData = Boolean((navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData);
    const weak = saveData || cores <= 2 || (typeof mem === 'number' && mem <= 2);
    const reduced = prefersReducedMotion();
    if (weak || reduced) {
      document.documentElement.setAttribute('data-ng-field', 'static');
      host.setAttribute('data-field', 'static');
      return () => { document.documentElement.removeAttribute('data-ng-field'); };
    }

    let handle: FieldHandle | null = null;
    try {
      handle = createPaperField(host, { mood: variant as FieldMood, still: false });
    } catch {
      host.classList.add('ng-bg-fallback');
      return;
    }
    handleRef.current = handle;
    (window as unknown as { __ngField?: unknown }).__ngField = handle;
    document.documentElement.classList.add('ngfx-field-live');
    document.documentElement.setAttribute('data-ng-field', 'live');
    host.setAttribute('data-field', 'live');
    return () => {
      document.documentElement.classList.remove('ngfx-field-live');
      delete (window as unknown as { __ngField?: unknown }).__ngField;
      handleRef.current = null;
      try { handle?.destroy(); } catch { /* nothing left to release */ }
    };
  }, [variant]);

  /* One field, two densities: the home hero keeps the approved `section` values, every other
     route carries `sectionDeep`. Switching the mood redraws the still frame in place, so a route
     change costs one draw and never a second WebGL context. */
  useEffect(() => {
    handleRef.current?.setMood((lift ? 'sectionDeep' : variant) as FieldMood);
  }, [lift, variant]);

  return <div className="ngfx-field" ref={hostRef} aria-hidden />;
}

export default BgLayer;
