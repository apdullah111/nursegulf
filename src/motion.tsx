import React, { useEffect, useRef, useState } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 3D tilt that follows the pointer. Pointer-only, and off for reduced motion. */
export function Tilt({ children, className = '', max = 6 }: { children: React.ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement | null>(null);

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
        el.style.transform = `perspective(900px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg) translateY(-3px)`;
        el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
        el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
      });
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      el.style.transform = '';
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
    };
  }, [max]);

  return <div ref={ref} className={'tilt ' + className}>{children}</div>;
}

/** Progress bar that grows to its value when it appears. */
export function Bar({ pct, tone, label }: { pct: number; tone?: 'teal' | 'amber'; label?: string }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(Math.max(0, Math.min(100, pct))));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <div className={'bar' + (tone ? ' ' + tone : '')} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}
      aria-label={label}>
      <i style={{ width: `${w}%` }} />
    </div>
  );
}

/** Number that counts up once, then stays. */
export function Counter({ value, suffix = '', duration = 700 }: { value: number; suffix?: string; duration?: number }) {
  const [n, setN] = useState(() => (reducedMotion() ? value : 0));
  useEffect(() => {
    if (reducedMotion()) { setN(value); return; }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{Math.round(n)}{suffix}</>;
}

/**
 * The site's one entrance.
 *
 * Every section, card and row enters the same way: it fades up by 14px as it comes into view, and
 * things that arrive together are staggered by their order on the page. One observer for the whole
 * app, one transition, no per-component wiring - a block opts in by matching one of the selectors
 * below, which is why a section added later inherits the behaviour without knowing it exists.
 *
 * Two properties keep it honest:
 *  - Nothing is hidden unless this code has run. The hidden state is scoped to `html.rv-on`, which
 *    only this hook adds, so a page whose script fails shows its content.
 *  - It moves `translate`, not `transform`. A card's hover lift is a transform, and an entrance that
 *    owned `transform` would either fight it or, with a fill mode, switch it off for good.
 */
const REVEAL = [
  '.ui-head', '.ui-sec', '.ui-card', '.ui-group', '.ui-empty',
  '.books-card', '.iv-card', '.ph-wall-item', '.ph-tile', '.doc-card',
  '.job', '.sch-card', '.stats > *', '.score-hero', '.ring-block',
].join(',');

export function useReveal(key: string) {
  useEffect(() => {
    const root = document.documentElement;
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    root.classList.add('rv-on');

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).setAttribute('data-rv', 'in');
        io.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });

    const scan = () => {
      /* Only what is below the first screen is held back. Anything a visitor can already see is
         marked in place and never animates, so the page is usable the instant it paints and no
         entrance ever delays a word or a control. */
      const fold = window.innerHeight * 0.94;
      let seq = 0;
      document.querySelectorAll(REVEAL).forEach((node) => {
        const el = node as HTMLElement;
        if (el.dataset.rv) return;
        if (el.getBoundingClientRect().top < fold) { el.setAttribute('data-rv', 'in'); return; }
        /* A long list - a job board runs to hundreds of rows - does not need every row to fade in:
           past two dozen the entrance is off, so scrolling stays cheap and the stagger stays a
           stagger rather than a wave. */
        if (seq >= 24) { el.setAttribute('data-rv', 'in'); return; }
        el.setAttribute('data-rv', 'out');
        el.style.setProperty('--rv-i', String(Math.min(seq, 5)));
        seq += 1;
        io.observe(el);
      });
    };

    /* Content arrives after the first paint - a lazy route, a bank group, a job list - and on a
       first load React can replace the prerendered tree outright, which takes the node a watcher
       was holding with it. So the scan runs on a decaying schedule for the first few seconds (the
       page is settling, and this is a querySelectorAll over a few dozen nodes) and the mutation
       observer watches the body, which no render replaces. */
    const timers = [0, 120, 400, 900, 1800, 3000].map((ms) => window.setTimeout(scan, ms));
    let queued = 0;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = window.setTimeout(() => { queued = 0; scan(); }, 180);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      if (queued) window.clearTimeout(queued);
      mo.disconnect();
      io.disconnect();
    };
  }, [key]);
}

/** Decorative 3D composition for the hero. Pure CSS, no WebGL. */
export function Orb() {
  return (
    <div className="orb" aria-hidden>
      <div className="orb-ring r1" />
      <div className="orb-ring r2" />
      <div className="orb-ring r3" />
      <div className="orb-core" />
    </div>
  );
}
