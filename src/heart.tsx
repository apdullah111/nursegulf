import React, { useEffect, useRef, useState } from 'react';
import { reducedMotion } from './motion';
import { detectTier } from './scene/quality';
const Heart3D = React.lazy(() => {
  try { performance.mark('ng:import-start'); } catch (e) {}
  return import('./Heart3D').then((m) => { try { performance.mark('ng:import-done'); } catch (e) {} return { default: m.Heart3D }; });
});

/** Anatomical hero: the Human Reference Atlas heart in natural tissue colour,
    with pointer parallax. Nothing is drawn in its place before it arrives. */
const BASE = (import.meta as any).env?.BASE_URL || '/';

export function Heart() {
  const ref = useRef<HTMLDivElement | null>(null);
  /* A still of the frame the canvas draws first. It lives here, not inside Heart3D,
     because Heart3D mounts a frame after load and this has to be on screen from the
     hero's first paint. It fades out on the canvas's first painted frame. */
  const posterRef = useRef<HTMLImageElement | null>(null);
  // the model and its loader are their own chunks: mount after first paint
  const [mount3d, setMount3d] = useState(false);
  /* tier 2 is a coarse pointer without the cores or the memory to draw this: the same
     poster the model itself paints while it loads, and no WebGL context at all. Mounting
     the scene there cost the landing page 1 frame per second for its first eight seconds
     on a 4x-throttled mobile profile, so the hero never appeared to respond. */
  const [posterOnly, setPosterOnly] = useState(false);
  useEffect(() => {
    /* ?lite=1 leaves the page without any 3D: the escape hatch for a slow device */
    if (/(?:^|[?&])lite=1/.test(window.location.hash || window.location.search)) return;
    if (detectTier() === 2) { setPosterOnly(true); return; }
    /* The model is the heaviest thing on the page. It mounts once the page has loaded and one
       frame has been painted, so its download and its first frame never sit in front of the text.
       Deliberately NOT requestIdleCallback: the field's own animation loop means the browser never
       reports an idle period, so every visitor paid the full 4s timeout before the heart appeared
       (measured on the live site at 360: idle fired by didTimeout at 4,008ms). One frame after load
       is the same "after first paint" guarantee without the deadline. */
    let id = 0;
    let done = false;
    const start = () => {
      if (done) return;
      id = requestAnimationFrame(() => { if (!done) setMount3d(true); });
    };
    const onLoad = () => start();
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', onLoad, { once: true });
    return () => {
      done = true;
      window.removeEventListener('load', onLoad);
      cancelAnimationFrame(id);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty('--px', px.toFixed(3));
        el.style.setProperty('--py', py.toFixed(3));
      });
    };
    const leave = () => { el.style.setProperty('--px', '0'); el.style.setProperty('--py', '0'); };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="heart-stage" ref={ref} aria-hidden>
      <div className="heart-halo" style={posterOnly ? { animation: 'none' } : undefined} />
      <div className="heart-3d">
        {/* nothing stands in for the model: the hero stays empty until the
            anatomical heart itself is on screen, so no other heart is ever seen */}
        {/* One still per fill the hero uses. The canvas sizes the specimen from --heart-fill, and a
            still that is a different size from the canvas it fades into is a visible twitch on the
            first element on the page. Each source is the hero's own frame at that breakpoint, so
            the two agree at every width the site serves; only the one the browser picks is
            downloaded. The order matters: <picture> takes the first source that matches, while the
            stylesheet takes the last rule that matches, so the most specific query comes first.
            The plain src is the widest-tier still and the fallback for a browser without picture. */}
        <picture>
          <source media="(max-width: 600px) and (max-height: 660px)" srcSet={BASE + 'models/heart-poster-55.webp'} />
          <source media="(max-width: 600px) and (max-height: 740px)" srcSet={BASE + 'models/heart-poster-60.webp'} />
          <source media="(max-width: 600px)" srcSet={BASE + 'models/heart-poster-70.webp'} />
          <source media="(min-width: 1120px)" srcSet={BASE + 'models/heart-poster-62.webp'} />
          <source media="(min-width: 920px) and (max-width: 1119px)" srcSet={BASE + 'models/heart-poster-70.webp'} />
          <source media="(max-width: 919px)" srcSet={BASE + 'models/heart-poster.webp'} />
          <img
            ref={posterRef}
            className="heart-poster"
            src={BASE + 'models/heart-poster.webp'}
            alt=""
            decoding="async"
          />
        </picture>
        {mount3d && <React.Suspense fallback={null}><Heart3D onFirstFrame={() => posterRef.current?.classList.add('is-gone')} /></React.Suspense>}
      </div>
      {!posterOnly && (
        <div className="heart-sparks">
          {Array.from({ length: 9 }).map((_, i) => <i key={i} style={{ ['--i' as any]: i }} />)}
        </div>
      )}
    </div>
  );
}

/** Giant number inside a glowing ring, counting up once. */
export function Ring({ value, suffix = '%', label, size = 168 }: { value: number; suffix?: string; label?: string; size?: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const [n, setN] = useState(() => (reducedMotion() ? value : 0));
  useEffect(() => {
    if (reducedMotion()) { setN(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      setN(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(value)}${suffix}${label ? ' ' + label : ''}`}>
      <svg viewBox="0 0 110 110">
        <circle className="ring-track" cx="55" cy="55" r={r} />
        <circle className="ring-bar" cx="55" cy="55" r={r} strokeDasharray={c} strokeDashoffset={c - (Math.min(100, n) / 100) * c} />
      </svg>
      <div className="ring-mid"><b>{Math.round(n)}{suffix}</b>{label && <span>{label}</span>}</div>
    </div>
  );
}
