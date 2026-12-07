import React from 'react';
import bayPhoto from './bay-photo.webp';

/**
 * The bay is a photograph of a room, not a drawing of one.
 *
 * Everything that is ours is layered on top as a device: the monitor, the pump, the IV pole.
 * The photograph itself carries the room, the bed and the patient, and it carries them with
 * lighting and skin that no vector shape reaches. The chest region breathes by masking a
 * second copy of the same photograph and scaling it by about one percent, so the motion is
 * one composited transform and nothing re-renders.
 *
 * The photograph is generated, not licensed stock, so there is no real patient in it. Its
 * prompt is recorded in OBJECT-MODEL.md so it can be reproduced.
 */

type Props = {
  bagRef: React.Ref<SVGGElement>;
  hookRef: React.Ref<SVGGElement>;
  hubRef: React.Ref<SVGGElement>;
  bagAttached: boolean;
  lineAttached: boolean;
  flowing: boolean;
  onBagClick?: () => void;
};

export function Bay({ bagRef, hookRef, hubRef, bagAttached, lineAttached, flowing, onBagClick }: Props) {
  return (
    <div className="sim-bay">
      <img className="sim-bay-photo" src={bayPhoto} alt="" draggable={false} />
      {/* the chest, breathing: a clipped second copy of the same photograph */}
      <img className="sim-bay-photo sim-bay-breath" src={bayPhoto} alt="" aria-hidden="true" draggable={false} />

      <svg className="sim-svg" viewBox="0 0 100 125" preserveAspectRatio="none" aria-hidden="true">
        {/* IV pole: chrome, a hook crown, a base with castors. Ours, because the learner
            has to hang things on it. */}
        <g className="sim-pole">
          <defs>
            <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#8fa3aa" />
              <stop offset="0.35" stopColor="#eef6f8" />
              <stop offset="0.6" stopColor="#c3d2d8" />
              <stop offset="1" stopColor="#7f939b" />
            </linearGradient>
            <linearGradient id="fluid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#eaf6fb" stopOpacity="0.95" />
              <stop offset="1" stopColor="#cfe8f3" stopOpacity="0.98" />
            </linearGradient>
          </defs>
          <rect x="3.05" y="9.5" width="0.5" height="88" rx="0.25" fill="url(#chrome)" />
          {/* hook crown */}
          <path d="M1.6 10.2 h3.4" stroke="#cfdde2" strokeWidth="0.4" fill="none" />
          <path d="M2.1 10.2 v1.6 a1.1 1.1 0 0 0 2.2 0 v-1.6" stroke="#cfdde2" strokeWidth="0.32" fill="none" />
          {/* base */}
          <path d="M0.7 97.4 h5.2" stroke="#b9c8ce" strokeWidth="0.45" fill="none" />
          <circle cx="1.0" cy="98.2" r="0.42" fill="#8b9ba2" />
          <circle cx="6.0" cy="98.2" r="0.42" fill="#8b9ba2" />
        </g>

        {/* the bag, when one is hung: fluid, a drip chamber, and a port */}
        <g
          ref={bagRef}
          className={'sim-bag' + (bagAttached ? ' on' : '')}
          role={bagAttached ? 'button' : undefined}
          aria-label={bagAttached ? 'Fluid bag, take it down' : undefined}
          tabIndex={bagAttached ? 0 : undefined}
          onClick={bagAttached ? onBagClick : undefined}
          onKeyDown={bagAttached ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onBagClick?.(); } } : undefined}
        >
          <path d="M8.0 11.2 h1.6" stroke="#dbe9ee" strokeWidth="0.3" fill="none" />
          <rect x="6.2" y="11.6" width="7.2" height="13.2" rx="1.4" className="sim-bag-body" />
          <rect x="6.2" y="13.4" width="7.2" height="11.4" rx="1.3" fill="url(#fluid)" opacity="0.92" />
          <rect x="7.0" y="12.1" width="1.0" height="11.6" rx="0.5" fill="#ffffff" opacity="0.35" />
          {/* drip chamber */}
          <rect x="9.2" y="25.2" width="1.3" height="3.0" rx="0.45" fill="#e8f4f9" opacity="0.9" />
          <circle cx="9.85" cy="27.0" r="0.22" fill="#9fd3e6" className="sim-bag-drop" />
        </g>

        {/* where a bag goes */}
        <g ref={hookRef} className="sim-hook">
          <circle cx="9.8" cy="11.0" r="2.0" />
        </g>

        {/* the line: a tube from the drip chamber to the cannula, with a sag and a highlight */}
        {lineAttached && (
          <g className={'sim-line' + (flowing ? ' flowing' : '')}>
            <path d="M9.85 28.4 C 10.6 42, 15.5 62, 26.5 78.5" fill="none" className="sim-line-core" />
            <path d="M9.85 28.4 C 10.6 42, 15.5 62, 26.5 78.5" fill="none" className="sim-line-hi" />
          </g>
        )}

        {/* the cannula hub on the back of his hand: where a line attaches */}
        <g ref={hubRef} className={'sim-hub' + (lineAttached ? ' on' : '')}>
          <circle cx="26.5" cy="78.5" r="2.1" />
        </g>
      </svg>
    </div>
  );
}
