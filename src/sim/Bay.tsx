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
  cannulaIn: boolean;
  flowing: boolean;
  /** 0..1 of the bag still to run */
  bagFill: number;
  onBagClick?: () => void;
};

export function Bay({ bagRef, hookRef, hubRef, bagAttached, lineAttached, flowing, cannulaIn, bagFill, onBagClick }: Props) {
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
          <rect x="4.05" y="16.2" width="0.5" height="82" rx="0.25" fill="url(#chrome)" />
          {/* hook crown */}
          <path d="M2.6 16.9 h3.4" stroke="#cfdde2" strokeWidth="0.4" fill="none" />
          <path d="M3.1 16.9 v1.6 a1.1 1.1 0 0 0 2.2 0 v-1.6" stroke="#cfdde2" strokeWidth="0.32" fill="none" />
          {/* base */}
          <path d="M1.7 98.2 h5.2" stroke="#b9c8ce" strokeWidth="0.45" fill="none" />
          <circle cx="2.0" cy="99.0" r="0.42" fill="#8b9ba2" />
          <circle cx="7.0" cy="99.0" r="0.42" fill="#8b9ba2" />
        </g>

        {/* the bag, when one is hung. It has to read as a bag of fluid at 360 px:
            contrast against the wall, a label, a drip chamber, and a fluid level that
            falls as it runs. The tappable area is larger than the drawing, because a
            thumb is not a mouse. */}
        <g
          ref={bagRef}
          className={'sim-bag' + (bagAttached ? ' on' : '')}
          role={bagAttached ? 'button' : undefined}
          aria-label={bagAttached ? 'Fluid bag, running at 15000 mL/h, take it down' : undefined}
          tabIndex={bagAttached ? 0 : undefined}
          onClick={bagAttached ? onBagClick : undefined}
          onKeyDown={bagAttached ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onBagClick?.(); } } : undefined}
        >
          {/* hit area: at least 44 by 44 CSS px on a phone, wider than the drawing */}
          <rect x="2.5" y="15.0" width="16" height="21.5" fill="transparent" />
          {/* the hanger */}
          <path d="M8.2 16.9 h5.4" stroke="#cfe6f0" strokeWidth="0.34" fill="none" />
          <rect x="10.3" y="16.5" width="1.3" height="1.0" rx="0.25" fill="#dfeef4" opacity="0.95" />
          {/* the bag: clear film, then the fluid inside it */}
          <rect x="6.4" y="17.3" width="9.0" height="15.4" rx="1.6" className="sim-bag-body" />
          <rect
            x="6.9"
            y={31.6 - 12.2 * bagFill}
            width="8.0"
            height={12.2 * bagFill}
            rx="1.2"
            className="sim-bag-fluid"
          />
          <path d={`M6.9 ${31.6 - 12.2 * bagFill} h8.0`} stroke="#f2fbff" strokeWidth="0.36" opacity="0.95" />
          {/* label: a real bag carries one, so this one has a label band, not invented text */}
          <rect x="7.4" y="23.0" width="7.0" height="4.8" rx="0.35" fill="#f4fbfd" opacity="0.96" />
          <path d="M7.9 24.3 h3.6 M7.9 25.3 h4.8 M7.9 26.3 h2.8" stroke="#25454f" strokeWidth="0.22" opacity="0.78" />
          {/* drip chamber and a falling drop */}
          <rect x="10.3" y="32.8" width="1.5" height="3.6" rx="0.5" className="sim-bag-chamber" />
          <circle cx="11.05" cy="34.6" r="0.28" className="sim-bag-drop" />
        </g>

        {/* where a bag goes */}
        <g ref={hookRef} className="sim-hook">
          <circle cx="10.9" cy="17.6" r="2.2" />
        </g>

        {/* the line: a tube from the drip chamber to the cannula, with a sag and a highlight */}
        {lineAttached && (
          <g className={'sim-line' + (flowing ? ' flowing' : '')}>
            <path d="M11.05 36.6 C 11.6 47, 16.4 63, 26.5 78.5" fill="none" className="sim-line-core" />
            <path d="M11.05 36.6 C 11.6 47, 16.4 63, 26.5 78.5" fill="none" className="sim-line-hi" />
          </g>
        )}

        {/* where a cannula goes, and the hub once one is in: where a line attaches */}
        <g ref={hubRef} className={'sim-hub' + (cannulaIn ? ' in' : '') + (lineAttached ? ' on' : '')}>
          <circle cx="26.5" cy="78.5" r="2.1" />
        </g>
      </svg>
    </div>
  );
}
