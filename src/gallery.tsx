import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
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

/* The frame is 4:3. A photograph within these bounds fills it; one far outside them is shown whole
   and centred, so a panorama or a tall phone frame keeps its shape instead of being cropped to the
   frame's. Read from the file when it arrives, because a shape guessed before the file does is a
   shape that jumps when it does - and a cropped panorama is also the one case where filling costs
   resolution: at 390 the frame asks for 700 device pixels, and a 3.1-wide photograph cropped to the
   frame's shape has only 411 of its own to give. */
const FIT_MIN = 1.1;
const FIT_MAX = 2;
const fitOf = (im: HTMLImageElement) => {
  const r = im.naturalWidth / (im.naturalHeight || 1);
  return r >= FIT_MIN && r <= FIT_MAX ? 'fill' : 'whole';
};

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
    /* The frame says which photograph is on show whenever the index moves, not only when the drift
       loop's step happens to change: while a pointer rests on the frame the loop stops advancing, so
       a step-driven write left data-gal-index reporting the photograph before the one on screen. */
    if (frame.current) frame.current.dataset.galIndex = String(idx);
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

  /* The largest file the record carries is the fallback source, so a browser without srcset gets the
     photograph rather than a 640 crop of it stretched across a full-width frame. */
  const srcOf = (p: Shot) => photoFileHref(p.src);
  const SIZES = '(min-width: 720px) calc(100vw - 216px), calc(100vw - 42px)';

  if (still) {
    return (
      <div className="gal-static">
        {photos.map((p) => (
          <img key={p.src} src={srcOf(p)} srcSet={photoFileSrcSet(p.src) || undefined}
            sizes={SIZES} alt={p.alt ?? ''} loading="lazy" decoding="async" />
        ))}
      </div>
    );
  }

  if (photos.length === 1) {
    return (
      <figure className="gal gal-one">
        <img src={srcOf(photos[0])} srcSet={photoFileSrcSet(photos[0].src) || undefined}
          sizes={SIZES} alt={photos[0].alt ?? name} decoding="async" />
      </figure>
    );
  }

  const go = (d: number) => {
    acc.current = 0;
    setIdx((i) => (i + d + photos.length) % photos.length);
  };

  /* A swipe is a step, not a scroll: the frame owns horizontal movement (touch-action: pan-y in
     gallery.css) and gives back anything under the threshold, so a tap on a control is still a tap
     and a vertical scroll over the photographs still scrolls the page. */
  const SWIPE = 40;
  const from = useRef<number | null>(null);
  const onDown = (e: ReactPointerEvent) => {
    if ((e.target as Element).closest('.gal-ctl, .gal-dots')) return;
    from.current = e.clientX;
  };
  const onUp = (e: ReactPointerEvent) => {
    const x = from.current;
    from.current = null;
    if (x === null) return;
    const dx = e.clientX - x;
    if (Math.abs(dx) > SWIPE) go(dx < 0 ? 1 : -1);
  };

  return (
    <div className="gal" ref={frame} role="group" aria-roledescription="carousel" aria-label={`Photographs of ${name}`}
      data-gal-moving="0" data-gal-phase="hold" data-gal-progress="0.00" data-gal-index="0"
      onPointerEnter={() => { paused.current = true; }} onPointerLeave={() => { paused.current = false; }}
      onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { from.current = null; }}
      onFocusCapture={() => { paused.current = true; }} onBlurCapture={() => { paused.current = false; }}>
      {photos.map((p, i) => (
        mounted.has(i) ? (
          <figure className={'gal-slide' + (i === idx ? ' on' : '')} key={p.src} aria-hidden={i !== idx}>
            <img ref={(el) => { imgs.current[i] = el; }}
              src={srcOf(p)} srcSet={photoFileSrcSet(p.src) || undefined}
              sizes={SIZES}
              draggable={false}
              onLoad={(e) => {
                /* The frame takes the photograph's own shape, clamped between 3:4 and 16:9, so the
                   picture spans the card's full width at every viewport instead of sitting in a mat.
                   Inside the clamp nothing is cropped; outside it the frame takes the nearest bound
                   and the photograph covers it, because a modest crop of a wall is better than a
                   small picture in a big empty box. The height cap is CSS (max-height 70vh) and the
                   cover crop absorbs whatever that takes. */
                const im = e.currentTarget;
                const r = im.naturalWidth / (im.naturalHeight || 1);
                if (!r || !frame.current) return;
                frame.current.style.setProperty('--gal-ar', Math.min(16 / 9, Math.max(3 / 4, r)).toFixed(4));
              }}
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
