import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../scene/quality';

/**
 * The practice count as a hero figure: a dark disc inside a slow ring of particles, with the number
 * counting up once.
 *
 * The number is real text and the markup carries the final value, so the page is correct with
 * JavaScript off and a crawler reads 1300, not 0. The count-up only rewrites the text on the client,
 * only when the visitor allows motion, and only when the page has just loaded - if the script arrives
 * late the true number is simply already there.
 */
export function HeroStat({ value, label, caption }: { value: number; label: string; caption: string }) {
  const num = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = num.current;
    if (!el) return;
    const settle = () => { el.textContent = String(value); };
    if (prefersReducedMotion() || performance.now() > 1600) { settle(); return; }
    let raf = 0;
    const started = performance.now();
    const duration = 1500;
    const tick = (t: number) => {
      const p = Math.min(1, (t - started) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = String(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else settle();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <div className="hero-stat">
      <div className="hs-orb">
        <span className="hs-ring" aria-hidden>
          {Array.from({ length: 26 }).map((_, i) => <i key={i} style={{ ['--i' as any]: i }} />)}
        </span>
        <div className="hs-disc">
          <span className="hs-label">{label}</span>
          <b className="hs-num"><span ref={num}>{value}</span></b>
        </div>
      </div>
      <p className="hs-cap">{caption}</p>
    </div>
  );
}

export default HeroStat;
