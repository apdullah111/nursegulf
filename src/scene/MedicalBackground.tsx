import { useEffect, useRef } from 'react';
import { createEngine, Engine } from './engine';
import { detectTier, densityFor, webglAvailable, Tier } from './quality';
import { motionState, subscribeMotion } from './motionPref';
import { subscribeFrameBudget } from './renderBudget';

type Props = { motion: boolean; quiet?: boolean; onReady: () => void; onUnavailable: () => void };

/**
 * Mounts the WebGL layer. It reports back so the page can keep the old 2D dots
 * when WebGL is missing, and it never throws into React: a failure here has to
 * leave the site exactly as it was.
 */
export default function MedicalBackground({ motion, quiet = false, onReady, onUnavailable }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Engine | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !webglAvailable()) {
      onUnavailable();
      return;
    }
    /* a fresh canvas per mount: a canvas that has had a context disposed cannot host a second renderer,
       which is exactly what a double-mounted effect does in development */
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    let engine: Engine;
    try {
      engine = createEngine(canvas, { density: densityFor(detectTier()), tier: detectTier(), motion: motionState(), quiet });
    } catch {
      onUnavailable();
      return;
    }
    engineRef.current = engine;
    onReady();

    /* The backdrop is decoration. It animates while a visitor is arriving, then it stops and the
       frame it left behind drifts on a CSS transform: the GPU should not run all evening for a
       scene nobody is watching. Same rule as the hero heart. */
    const stillTimer = window.setTimeout(() => {
      const e = engineRef.current;
      if (!e) return;
      e.setMotion(false);
      e.renderStill();
      hostRef.current?.classList.add('scene-still');
    }, 9000);

    const onVisibility = () => {
      if (!engineRef.current) return;
      if (document.hidden) engineRef.current.stop();
      else engineRef.current.setMotion(motion);
    };

    let frame = 0;
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const nx = (event.clientX / window.innerWidth) * 2 - 1;
        const ny = (event.clientY / window.innerHeight) * 2 - 1;
        engineRef.current?.setPointer(nx, ny);
      });
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      engineRef.current?.stop();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.clearTimeout(stillTimer);
      if (frame) cancelAnimationFrame(frame);
      engineRef.current?.dispose();
      engineRef.current = null;
      canvas.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* the piece follows the route, so one specimen loads only where it belongs */
  useEffect(() => {
    const kindFor = () => {
      const h = window.location.hash;
      if (h.startsWith('#/courses')) return 'kidney' as const;
      if (h.startsWith('#/scholarships')) return 'lung' as const;
      return null;
    };
    if (/(?:^|[?&])lite=1/.test(window.location.hash || window.location.search)) return;
    engineRef.current?.setAnatomy(kindFor());
    const onHash = () => engineRef.current?.setAnatomy(kindFor());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  /* while the hero heart is on screen it owns the frame budget */
  useEffect(() => subscribeFrameBudget((paused) => {
    if (paused) engineRef.current?.stop();
    else engineRef.current?.setMotion(motionState());
  }), []);

  /* subscribe, do not rely on a prop reaching a component inside a lazy boundary */
  useEffect(() => {
    const off = subscribeMotion((on) => engineRef.current?.setMotion(on));
    return off;
  }, []);

  return <div ref={hostRef} className="scene3d" aria-hidden="true" />;
}
