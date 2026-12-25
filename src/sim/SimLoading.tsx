/* ============================================================================
   SimLoading — the ICU bay's opening state.

   Sim.tsx renders this as `{!ready && <SimLoading />}` until the bay photograph
   has decoded and the patient exists. The whole overlay is this file: its CSS
   is injected into <head> once at import, so nothing here costs a request.

   Three things it is built around:

   1. It covers the page on the first painted frame of the route. The field is a
      flat colour painted from CSS, with no image and no font to wait for, so
      there is no blank frame between the route rendering and this appearing.

   2. Every moving part is transform or opacity only, so the animation keeps
      running on the compositor while the main thread is busy decoding the
      photograph and building the engine. No JavaScript runs per frame.

   3. It says what is happening and claims no progress. No bar, no percentage,
      no countdown: the trace is a monitor coming up, not a measure of anything.

   The exit is the one thing a component cannot do while the parent unmounts it:
   React removes the node the frame `ready` flips. So on unmount the last frame
   is cloned into a ghost that fades over the reveal, frozen at the exact phase
   the trace was at. If the overlay was up for a fifth of a second or less there
   is nothing to fade from and the ghost is skipped.
   ========================================================================== */

import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export type SimLoadingProps = {
  /** What the overlay says it is doing. Defaults to the bay. */
  label?: string;
};

/* One waveform, four beats, 720 x 200: flat baseline, P, QRS, T. Drawn once and
   repeated as two copies side by side, so the scroll loops with no seam. */
const ECG =
  'M0 118L14 118C18 118 20 107 24 107C28 107 30 118 34 118L52 118L57 133L63 42L69 141L75 118L96 118' +
  'C102 118 106 95 114 95C122 95 126 118 132 118L180 118M180 118L194 118C198 118 200 107 204 107' +
  'C208 107 210 118 214 118L232 118L237 133L243 42L249 141L255 118L276 118C282 118 286 95 294 95' +
  'C302 95 306 118 312 118L360 118M360 118L374 118C378 118 380 107 384 107C388 107 390 118 394 118' +
  'L412 118L417 133L423 42L429 141L435 118L456 118C462 118 466 95 474 95C482 95 486 118 492 118' +
  'L540 118M540 118L554 118C558 118 560 107 564 107C568 107 570 118 574 118L592 118L597 133' +
  'L603 42L609 141L615 118L636 118C642 118 646 95 654 95C662 95 666 118 672 118L720 118';

const CSS = `
.ng-simboot{
  position:fixed;inset:0;z-index:2147482000;
  display:flex;align-items:center;justify-content:center;
  background:#070d10;overflow:hidden;
  contain:layout paint style;
  font-family:inherit;color:var(--c-ink,#dceef2);
  -webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;
  cursor:default;
}
/* the light the monitor throws into the room, not a halo stuck on the trace */
.ng-simboot::before{
  content:'';position:absolute;inset:-20%;pointer-events:none;
  background:radial-gradient(58% 40% at 50% 48%,rgba(19,148,135,.17),rgba(19,148,135,.05) 54%,transparent 76%);
}
.ng-simboot::after{
  content:'';position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(120% 90% at 50% 50%,transparent 46%,rgba(3,7,9,.55) 100%);
}
.ng-simboot-stack{
  position:relative;width:100%;max-width:720px;
  display:flex;flex-direction:column;align-items:center;
  padding:0 0 max(8px,env(safe-area-inset-bottom,0px));
  /* the field is up instantly; the trace rises the last few pixels into place,
     so an overlay that lives 150ms reads as a fade rather than a flash */
  animation:ng-simboot-rise .22s ease-out both;
}
.ng-simboot-kick{
  margin:0 0 clamp(18px,4.4vh,30px);
  font-size:10px;line-height:1;font-weight:700;
  letter-spacing:.34em;text-transform:uppercase;
  color:var(--c-ink-3,#7f979b);
}
.ng-simboot-strip{
  position:relative;width:100%;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 13%,#000 87%,transparent);
  mask-image:linear-gradient(90deg,transparent,#000 13%,#000 87%,transparent);
}
/* the monitor's own paper: 1mm and 5mm, at the two lowest opacities that still
   read on a phone in daylight */
.ng-simboot-grid{
  position:absolute;inset:0;pointer-events:none;
  background-image:
    linear-gradient(rgba(45,212,191,.05) 1px,transparent 1px),
    linear-gradient(90deg,rgba(45,212,191,.05) 1px,transparent 1px),
    linear-gradient(rgba(45,212,191,.09) 1px,transparent 1px),
    linear-gradient(90deg,rgba(45,212,191,.09) 1px,transparent 1px);
  background-size:12px 12px,12px 12px,60px 60px,60px 60px;
  -webkit-mask-image:linear-gradient(180deg,transparent,#000 16%,#000 84%,transparent);
  mask-image:linear-gradient(180deg,transparent,#000 16%,#000 84%,transparent);
}
.ng-simboot-row{
  position:relative;display:flex;width:256%;
  will-change:transform;
  animation:ng-simboot-scroll 3.2s linear infinite;
}
.ng-simboot-row svg{display:block;flex:0 0 50%;width:50%;height:auto}
.ng-simboot-glow{fill:none;stroke:rgba(45,212,191,.07);stroke-width:14;stroke-linecap:round;stroke-linejoin:round}
.ng-simboot-mid{fill:none;stroke:rgba(45,212,191,.22);stroke-width:3.6;stroke-linecap:round;stroke-linejoin:round}
.ng-simboot-line{fill:none;stroke:#b6fff2;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.ng-simboot-label{
  display:flex;align-items:center;gap:10px;
  margin:clamp(16px,3.6vh,26px) 0 0;
  font-size:15px;line-height:1.3;font-weight:600;letter-spacing:.004em;
  color:var(--c-ink,#dceef2);
}
.ng-simboot-dot{
  width:7px;height:7px;border-radius:50%;flex:none;
  background:var(--c-accent-bright,#2dd4bf);
  box-shadow:0 0 0 3px rgba(45,212,191,.13),0 0 12px rgba(45,212,191,.55);
  animation:ng-simboot-pulse 1.6s ease-in-out infinite;
}
@keyframes ng-simboot-scroll{
  from{transform:translate3d(0,0,0)}
  to{transform:translate3d(-50%,0,0)}
}
@keyframes ng-simboot-pulse{
  0%,100%{opacity:.4;transform:scale(.82)}
  50%{opacity:1;transform:scale(1)}
}
@keyframes ng-simboot-rise{
  from{opacity:0;transform:translate3d(0,5px,0)}
  to{opacity:1;transform:translate3d(0,0,0)}
}
/* the frame left behind when React removes the overlay: the same picture, one
   fade, with its moving parts held where they were */
.ng-simboot-ghost{animation:ng-simboot-out .24s ease-out both;pointer-events:none}
/* the words go first so they are never read over the words underneath, and the
   field follows them out */
.ng-simboot-ghost .ng-simboot-stack{animation:ng-simboot-fade .14s ease-in both}
.ng-simboot-ghost .ng-simboot-row,.ng-simboot-ghost .ng-simboot-dot{animation-play-state:paused !important}
@keyframes ng-simboot-out{to{opacity:0}}
@keyframes ng-simboot-fade{from{opacity:1}to{opacity:0}}
@media (prefers-reduced-motion: reduce){
  .ng-simboot-stack,.ng-simboot-row,.ng-simboot-dot{animation:none}
  .ng-simboot-ghost{animation:none}
}
`;

const STYLE_ID = 'ng-simboot-css';
function installStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  const parent = document.head || document.documentElement;
  if (parent) parent.appendChild(style);
  else document.addEventListener('DOMContentLoaded', installStyles, { once: true });
}
installStyles();

export function SimLoading({ label = 'Preparing the bay…' }: SimLoadingProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const born = useRef(0);

  /* A layout effect, not a passive one: React runs its cleanup before it takes
     the node out of the document, which is the only moment the trace's current
     position can still be read. */
  useLayoutEffect(() => {
    born.current = performance.now();
    const el = host.current;
    return () => {
      if (!el) return;
      if (performance.now() - born.current < 140) return;
      if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const phase = new Map<string, number | null>();
      const live = typeof (el as any).getAnimations === 'function' ? (el as any).getAnimations({ subtree: true }) : [];
      for (const a of live as any[]) phase.set(a.animationName, a.currentTime);

      const ghost = el.cloneNode(true) as HTMLDivElement;
      ghost.classList.add('ng-simboot-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ghost);

      /* the clone starts its animations at zero; put each one back where the
         live one was, so the trace does not jump on the way out */
      if (typeof (ghost as any).getAnimations === 'function') {
        for (const a of (ghost as any).getAnimations({ subtree: true }) as any[]) {
          if (a.animationName === 'ng-simboot-out') continue;
          const t = phase.get(a.animationName);
          if (typeof t === 'number') a.currentTime = t;
        }
      }

      const drop = () => {
        if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
      };
      /* only the fade itself ends the ghost: the children's animations bubble
         their own animationend up to here */
      ghost.addEventListener('animationend', (e) => {
        if (e.target === ghost && (e as AnimationEvent).animationName === 'ng-simboot-out') drop();
      });
      window.setTimeout(drop, 600);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  /* Into <body>, not where Sim.tsx renders it: main.wrap carries
     `animation:pageIn` on transform, and a transformed ancestor is the containing
     block for position:fixed - rendered in place, the overlay would be clipped to
     the wrap and slide with the page instead of covering the screen. */
  return createPortal(
    <div className="ng-simboot" ref={host} role="status" aria-live="polite">
      <div className="ng-simboot-stack">
        <p className="ng-simboot-kick" aria-hidden="true">ICU · ADULT</p>
        <div className="ng-simboot-strip" aria-hidden="true">
          <div className="ng-simboot-grid" />
          <div className="ng-simboot-row">
            <svg viewBox="0 0 720 200" width="720" height="200" focusable="false" aria-hidden="true">
              <path className="ng-simboot-glow" d={ECG} />
              <path className="ng-simboot-mid" d={ECG} />
              <path className="ng-simboot-line" d={ECG} />
            </svg>
            <svg viewBox="0 0 720 200" width="720" height="200" focusable="false" aria-hidden="true">
              <path className="ng-simboot-glow" d={ECG} />
              <path className="ng-simboot-mid" d={ECG} />
              <path className="ng-simboot-line" d={ECG} />
            </svg>
          </div>
        </div>
        <p className="ng-simboot-label">
          <span className="ng-simboot-dot" aria-hidden="true" />
          {label}
        </p>
      </div>
    </div>,
    document.body,
  );
}

export default SimLoading;
