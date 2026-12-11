import { useEffect, useRef, useState } from 'react';
import { photoFileHref, photoFileSrcSet } from './interview';
import './gallery.css';

/** How long one photograph holds before the next one starts to appear. */
const DWELL = 4000;
/** The scale a photograph drifts to across its hold. Small enough to read as breathing. */
const DRIFT = 0.045;
/** The crossfade, in milliseconds. It is declared in gallery.css; this is the same number so the
    phase the DOM reports and the transition the eye sees cannot drift apart. */
const FADE = 1000;

type Shot = { src: string; alt?: string; credit?: string };

const reduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The photographs of one hospital, in one frame.
 *
 * Everything that moves moves on the compositor: a crossfade on opacity and a slow scale drift on
 * transform, both written by a single requestAnimationFrame loop that stops when the frame is off
 * screen, when the tab is hidden, or while a pointer rests on it. Nothing here touches layout, so
 * the photographs arriving cannot shift the page: the frame's aspect ratio is fixed in CSS.
 *
 * The first two photographs load at the size they are shown at and the rest are mounted one ahead
 * of the frame, so a hospital with ten photographs pays for two of them before first paint.
 *
 * A single photograph is a composed frame, not a rail with one item on it. Reduced motion is a
 * static stack in reading order, with no loop and no controls.
 */
export function PhotoGallery({ photos, name }: { photos: Shot[]; name: string }) {
  const [idx, setIdx] = useState(0);
  const [still, setStill] = useState(reduced);
  const [mounted, setMounted] = useState(() => new Set([0, 1]));
  const frame = useRef<HTMLDivElement | null>(null);
  const bar = useRef<HTMLElement | null>(null);
  const imgs = useRef<(HTMLImageElement | null)[]>([]);
  const idxRef = useRef(0);
  const acc = useRef(0);
  const paused = useRef(false);
  const onScreen = useRef(true);

  useEffect(() => { setStill(reduced()); }, []);

  useEffect(() => {
    idxRef.current = idx;
    setMounted((m) => {
      const next = new Set(m);
      next.add(idx);
      next.add((idx + 1) % photos.length);
      return next.size === m.size ? m : next;
    });
  }, [idx, photos.length]);

  /* One loop for the whole gallery. It reads and writes refs, never React state, except on the
     frame where the photograph changes. */
  useEffect(() => {
    if (still || photos.length < 2) return;
    const el = frame.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { onScreen.current = e.isIntersecting; }, { threshold: 0.15 });
    io.observe(el);
    const vis = () => { onScreen.current = !document.hidden; };
    document.addEventListener('visibilitychange', vis);
    let raf = 0;
    let last = performance.now();
    let shownStep = -1;
    let shownRunning: boolean | null = null;
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (onScreen.current && !paused.current && !document.hidden) acc.current += dt;
      const p = Math.min(1, acc.current / DWELL);
      if (bar.current) bar.current.style.transform = `scaleX(${p.toFixed(3)})`;
      const im = imgs.current[idxRef.current];
      if (im) im.style.transform = `scale(${(1 + DRIFT * p).toFixed(4)})`;

      /* Say what it is doing, on the element, so the motion can be confirmed without knowing which
         node carries it. The first check of this component looked for a CSS animation inside .gal,
         found none, and reported the gallery as motionless: the motion is written per frame, so it
         has to be readable from the DOM or every future check repeats that. Written on the step
         rather than the frame - a hundred writes a hold instead of four hundred - and no stylesheet
         selects on these, so nothing is invalidated by them.
           data-gal-moving    "1" while the loop is advancing, "0" when paused or off screen
           data-gal-phase     "hold" or "dissolve" (the crossfade's last FADE milliseconds)
           data-gal-progress  0 to 1 through the hold
           data-gal-index     the photograph on show
           data-gal-scale     the drift currently applied to it */
      const step = Math.round(p * 100);
      if (step !== shownStep) {
        shownStep = step;
        el.dataset.galIndex = String(idxRef.current);
        el.dataset.galPhase = acc.current > DWELL - FADE ? 'dissolve' : 'hold';
        el.dataset.galProgress = p.toFixed(2);
        el.dataset.galScale = (1 + DRIFT * p).toFixed(3);
      }
      const running = onScreen.current && !paused.current && !document.hidden;
      if (running !== shownRunning) {
        shownRunning = running;
        el.dataset.galMoving = running ? '1' : '0';
      }

      if (acc.current >= DWELL) {
        acc.current = 0;
        const next = (idxRef.current + 1) % photos.length;
        idxRef.current = next;
        setIdx(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, [still, photos.length]);

  if (photos.length === 0) return null;

  if (still) {
    return (
      <div className="gal-static">
        {photos.map((p) => (
          <img key={p.src} src={photoFileHref(p.src, 640)} srcSet={photoFileSrcSet(p.src) || undefined}
            sizes="(min-width: 1140px) 1062px, calc(100vw - 42px)" alt={p.alt ?? ''} loading="lazy" decoding="async" />
        ))}
      </div>
    );
  }

  if (photos.length === 1) {
    return (
      <figure className="gal gal-one">
        <img src={photoFileHref(photos[0].src, 640)} srcSet={photoFileSrcSet(photos[0].src) || undefined}
          sizes="(min-width: 1140px) 1062px, calc(100vw - 42px)" alt={photos[0].alt ?? name} decoding="async" />
      </figure>
    );
  }

  const go = (d: number) => {
    acc.current = 0;
    setIdx((i) => (i + d + photos.length) % photos.length);
  };

  return (
    <div className="gal" ref={frame} role="group" aria-roledescription="carousel" aria-label={`Photographs of ${name}`}
      data-gal-moving="0" data-gal-phase="hold" data-gal-progress="0.00" data-gal-index="0"
      onPointerEnter={() => { paused.current = true; }} onPointerLeave={() => { paused.current = false; }}
      onFocusCapture={() => { paused.current = true; }} onBlurCapture={() => { paused.current = false; }}>
      {photos.map((p, i) => (
        mounted.has(i) ? (
          <figure className={'gal-slide' + (i === idx ? ' on' : '')} key={p.src} aria-hidden={i !== idx}>
            <img ref={(el) => { imgs.current[i] = el; }}
              src={photoFileHref(p.src, 640)} srcSet={photoFileSrcSet(p.src) || undefined}
              sizes="(min-width: 1140px) 1062px, calc(100vw - 42px)"
              alt={p.alt ?? ''} loading={i < 2 ? 'eager' : 'lazy'} decoding="async" />
          </figure>
        ) : null
      ))}
      <button className="gal-ctl gal-prev" type="button" data-browse="" aria-label="Previous photograph" onClick={() => go(-1)}>‹</button>
      <button className="gal-ctl gal-next" type="button" data-browse="" aria-label="Next photograph" onClick={() => go(1)}>›</button>
      <div className="gal-dots">
        {photos.map((p, i) => (
          <button key={p.src} type="button" data-browse="" className={i === idx ? 'on' : ''}
            aria-label={`Photograph ${i + 1} of ${photos.length}`} aria-current={i === idx}
            onClick={() => { acc.current = 0; setIdx(i); }} />
        ))}
      </div>
      <div className="gal-bar"><i ref={bar as any} /></div>
    </div>
  );
}
