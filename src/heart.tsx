import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from './motion';
import { detectTier } from './scene/quality';

/** The hero: the mark, with pointer parallax. Nothing is drawn behind it and nothing is
    loaded to replace it. */
const BASE = (import.meta as any).env?.BASE_URL || '/';

export function Heart() {
  const ref = useRef<HTMLDivElement | null>(null);
  /* The hero picture. Held as a ref so the element that is on screen from the first paint
     stays addressable. */
  const posterRef = useRef<HTMLImageElement | null>(null);
  /* tier 2 is a coarse pointer without the cores or the memory to run the halo animation
     behind the card. The scene used to mount there and cost the landing page 1 frame per
     second for its first eight seconds on a 4x-throttled mobile profile, so the hero never
     appeared to respond. The still is the same picture at every tier; only the motion goes. */
  const [posterOnly, setPosterOnly] = useState(false);
  useEffect(() => {
    /* tier 2 is a coarse pointer without the cores or the memory for the halo animation: the
       still is the same picture, but nothing moves behind it. */
    if (detectTier() === 2) setPosterOnly(true);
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
        {/* The mark, square and drawn at its own ratio: the stage is 4:5 and .heart-poster is
            object-fit: contain, so it sits centred with the glow behind it rather than being
            cropped or stretched. WebP where the browser takes it, PNG behind it, 2x for a retina
            display. Nothing is loaded to replace it. */}
        <picture>
          <source type="image/webp" srcSet={BASE + 'models/brand-mark.webp 1x, ' + BASE + 'models/brand-mark@2x.webp 2x'} />
          <img
            ref={posterRef}
            className="heart-poster"
            src={BASE + 'models/brand-mark.png'}
            srcSet={BASE + 'models/brand-mark.png 1x, ' + BASE + 'models/brand-mark@2x.png 2x'}
            width={460}
            height={460}
            alt=""
            decoding="async"
          />
        </picture>
      </div>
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
