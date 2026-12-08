/**
 * The analytics motion system.
 *
 * One vocabulary, taken from the opening screen he approved: something forms out of nothing,
 * holds dead still, and then stops being animated at all. Nothing loops, nothing pulses forever,
 * and nothing on this page moves after it has arrived.
 *
 * Four gestures, used for everything:
 *   form    - a card's contents assemble: fade up, a bar grows from its left edge, a ring draws,
 *             a number counts to its value and stops.
 *   travel  - one line of light crosses a card's top edge, once, in one direction.
 *   settle  - the final state is the resting state: no animation is left running.
 *   stillness - with prefers-reduced-motion, every value is simply there.
 *
 * Only transform, opacity and SVG stroke are animated. Nothing here animates a layout property,
 * which is what keeps the frame budget intact on a phone.
 */
import React, { useEffect, useRef, useState } from 'react';

/** The timing side of the motion system, in one place. These mirror the CSS variables in
    analytics.css (--ana-ease, --ana-dur-count, --ana-dur-ring); when the design system lands,
    both blocks move together and nothing else in this file changes. */
export const MOTION = {
  ease: 'cubic-bezier(.16,1,.3,1)',
  reveal: 760,
  count: 900,
  ring: 1150,
  bar: 900,
  spark: 760,
  stagger: 70,
};

export const useReducedMotion = () => {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on);
    return () => {
      mq.removeEventListener ? mq.removeEventListener('change', on) : mq.removeListener(on);
    };
  }, []);
  return reduced;
};

/** True once the element has been seen. It never flips back: a card animates on arrival, once. */
export function useInView<T extends Element>(threshold = 0.18) {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) { setSeen(true); io.disconnect(); }
        }
      },
      { threshold, rootMargin: '0px 0px -6% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/** A card, or anything in one, assembling into place. */
export function Reveal({
  children, delay = 0, className = '', as: Tag = 'article',
}: { children: React.ReactNode; delay?: number; className?: string; as?: any }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <Tag
      ref={ref}
      className={`ana-rv ${seen ? 'is-in' : ''} ${className}`.trim()}
      style={{ transitionDelay: seen ? `${delay}ms` : '0ms' }}
    >
      {children}
    </Tag>
  );
}

/** A number that counts to its value and stops. Tabular figures, fixed width, so nothing shifts. */
export function CountUp({
  value, suffix = '', duration = MOTION.count, delay = 0, decimals = 0,
}: { value: number; suffix?: string; duration?: number; delay?: number; decimals?: number }) {
  const reduced = useReducedMotion();
  const [n, setN] = useState(reduced ? value : 0);
  const final = decimals ? value.toFixed(decimals) : String(Math.round(value));
  useEffect(() => {
    if (reduced) { setN(value); return; }
    let raf = 0;
    let timer = 0;
    const run = () => {
      const t0 = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / duration);
        const eased = 1 - Math.pow(1 - p, 5);
        setN(value * eased);
        if (p < 1) raf = requestAnimationFrame(tick);
        else setN(value);
      };
      raf = requestAnimationFrame(tick);
    };
    timer = window.setTimeout(run, delay);
    return () => { clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [value, duration, delay, reduced]);
  return (
    <span className="ana-num" style={{ minWidth: `${final.length}ch` }}>
      <span aria-hidden="true">{decimals ? n.toFixed(decimals) : Math.round(n)}{suffix}</span>
      <span className="ana-sr">{final}{suffix}</span>
    </span>
  );
}

const TICKS = [40, 60, 75];

/** The readiness ring: draws once, then holds. Band boundaries sit on the ring as ticks. */
export function Gauge({
  value, label, size = 216, empty = false,
}: { value: number | null; label: string; size?: number; empty?: boolean }) {
  const reduced = useReducedMotion();
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  const R = 96;
  const C = 2 * Math.PI * R;
  const v = Math.max(0, Math.min(100, value ?? 0));
  const offset = C * (1 - (seen || reduced ? v : 0) / 100);
  const pt = (pct: number, r: number) => {
    const a = ((pct / 100) * 360 - 90) * (Math.PI / 180);
    return { x: 110 + r * Math.cos(a), y: 110 + r * Math.sin(a) };
  };
  return (
    <div className="ana-gauge" ref={ref} style={{ width: size, height: size }}>
      <svg viewBox="0 0 220 220" className="ana-gauge-svg" role="img" aria-label={
        empty ? `${label}: not measured yet` : `${label}: ${v} percent`
      }>
        <defs>
          <linearGradient id="anaGauge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f766e" />
            <stop offset="52%" stopColor="#2dd4bf" />
            <stop offset="100%" stopColor="#9df0cd" />
          </linearGradient>
        </defs>
        <circle className="ana-gauge-track" cx="110" cy="110" r={R} />
        {TICKS.map((t) => {
          const a = pt(t, R - 14);
          const b = pt(t, R + 9);
          return <line key={t} className="ana-gauge-tick" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
        <circle
          className="ana-gauge-fill"
          cx="110" cy="110" r={R}
          strokeDasharray={C}
          strokeDashoffset={offset}
          style={{ transition: reduced ? 'none' : `stroke-dashoffset ${MOTION.ring}ms ${MOTION.ease}` }}
        />
      </svg>
      <div className="ana-gauge-mid">
        {empty || value === null ? (
          <>
            <b className="ana-gauge-empty">Not measured</b>
            <span className="ana-gauge-sub">yet</span>
          </>
        ) : (
          <>
            <b className="ana-gauge-value"><CountUp value={v} suffix="%" /></b>
            <span className="ana-gauge-sub">{label}</span>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A bar that grows from its left edge.
 *
 * It used to carry a second mark showing the area's share of the exam, drawn on the same axis as the
 * accuracy. Those are different quantities - how well you do in an area says nothing about how much
 * of the exam it is worth - so putting them on one scale invited a comparison that does not exist
 * ("I am past the mark"), and the weight is already stated in words beside the number.
 */
export function GrowBar({
  value, tone = 'teal', delay = 0,
}: { value: number; tone?: 'teal' | 'amber' | 'red'; delay?: number }) {
  const reduced = useReducedMotion();
  const [ref, seen] = useInView<HTMLDivElement>(0.4);
  const v = Math.max(0, Math.min(1, value));
  const shown = seen || reduced ? v : 0;
  return (
    <div className="ana-track" ref={ref}>
      <i
        className={`ana-fill ${tone}`}
        style={{
          transform: `scaleX(${shown})`,
          transition: reduced ? 'none' : `transform ${MOTION.bar}ms ${MOTION.ease} ${delay}ms`,
        }}
      />
      {/* The handle rides the leading edge of the fill: its position is the score, so it moves with
          the bar and means the same thing the number beside it means. A row with no answers draws
          nothing - four handles pinned at zero would be four marks saying nothing. */}
      {v > 0 && (
        <i
          className="ana-mark"
          style={{
            left: `${shown * 100}%`,
            transition: reduced ? 'none' : `left ${MOTION.bar}ms ${MOTION.ease} ${delay}ms`,
          }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

/** One line of light, one direction, once, when its card has arrived. */
export function Sweep() {
  return <span className="ana-sweep" aria-hidden="true" />;
}
