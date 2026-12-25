import React from 'react';
import bayPhoto from './bay-photo-room.webp';
import floorRefl from './floor-refl.webp';

/**
 * The bay is a photograph of a room, not a drawing of one.
 *
 * Everything that is ours is layered on top as a device: the monitor, the pump, the IV pole.
 * The photograph itself carries the room, the bed and the patient, and it carries them with
 * lighting and skin that no vector shape reaches. The chest region breathes by masking a
 * second copy of the same photograph and scaling it by about one percent, so the motion is
 * one composited transform and nothing re-renders.
 *
 * The photograph is generated, not licensed stock, so there is no real patient in it. The
 * generation record was not kept, so it cannot be reproduced exactly.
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

import { gaugeOf, odRatio, cannulaGauge } from './gauges';



export function Bay({ bagRef, hookRef, hubRef, bagAttached, lineAttached, flowing, cannulaIn, bagFill, onBagClick }: Props) {
  /* read at render, not at import: the learner can change the gauge mid-run, and the hub has to
     change with it */
  const CANNULA_GAUGE = cannulaGauge();
  return (
    <div className="sim-bay">
      <img className="sim-bay-photo" src={bayPhoto} alt="" draggable={false} />
      {/* the chest, breathing: a clipped second copy of the same photograph */}
      <img className="sim-bay-photo sim-bay-breath" src={bayPhoto} alt="" aria-hidden="true" draggable={false} />
      {/* the floor takes the bed's light: the bottom of the photograph, mirrored, squashed
          and faded inside the asset itself, so no mask and no filter is composited at run time */}
      <div className="sim-refl" aria-hidden="true" style={{ backgroundImage: `url(${floorRefl})` }} />
      {/* the patient's colour follows the circulation: grey and washed out while the
          pressure is too low to perfuse skin, warmer as it comes back. Opacity only. */}
      <div className="sim-perf" aria-hidden="true" />

      <svg className="sim-svg" viewBox="0 0 100 125" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          {/* clear fluid: no blue, it reads through its edges and the light on it */}
          <linearGradient id="bagFluid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.58" />
            <stop offset="0.22" stopColor="#e2ebef" stopOpacity="0.55" />
            <stop offset="0.55" stopColor="#eff6f9" stopOpacity="0.42" />
            <stop offset="0.82" stopColor="#e4edf1" stopOpacity="0.52" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.62" />
          </linearGradient>
        </defs>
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
          aria-label={bagAttached ? 'Pressure bag wide open, running at 15,000 mL/h, roughly a litre in four minutes. Take it down.' : undefined}
          tabIndex={bagAttached ? 0 : undefined}
          onClick={bagAttached ? onBagClick : undefined}
          onKeyDown={bagAttached ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onBagClick?.(); } } : undefined}
        >
          {/* hit area: at least 44 by 44 CSS px on a phone, wider than the drawing */}
          <rect x="-3.2" y="15.6" width="16.4" height="21.4" fill="transparent" />
          {/* the hanger eye, over the hook */}
          <path d="M5.2 15.9 v1.5" stroke="#dfeef4" strokeWidth="0.32" fill="none" />
          <ellipse cx="5.2" cy="17.1" rx="0.95" ry="0.62" fill="none" stroke="#e8f4fa" strokeWidth="0.26" opacity="0.9" />
          {/* the bag: clear film with a tapered body, wider at the top, then the fluid inside it */}
          <path d="M1.3 18.7 q0-0.9 0.9-0.9 h6.0 q0.9 0 0.9 0.9 l-0.7 13.2 q0 0.7-0.7 0.7 h-5.7 q-0.7 0-0.7-0.7 z"
            className="sim-bag-body" />
          <clipPath id="bagClip">
            <path d="M1.3 18.7 q0-0.9 0.9-0.9 h6.0 q0.9 0 0.9 0.9 l-0.7 13.2 q0 0.7-0.7 0.7 h-5.7 q-0.7 0-0.7-0.7 z" />
          </clipPath>
          <g clipPath="url(#bagClip)">
            <rect x="0.6" y={32.6 - 13.2 * bagFill} width="9.2" height={13.2 * bagFill} fill="url(#bagFluid)" />
          </g>
          {/* the meniscus: the line the fluid surface makes against the film */}
          <ellipse cx="5.2" cy={32.6 - 13.2 * bagFill} rx="3.4" ry="0.34" className="sim-bag-meniscus" />
          <path d={`M2.0 ${32.0 - 12.4 * bagFill} q-0.15 ${6.2 * bagFill} 0.35 ${12.0 * bagFill}`} stroke="#ffffff" strokeWidth="0.22" opacity="0.5" fill="none" />
          {/* label: a real bag carries one, so this one has real words on it, small enough
              to read as print rather than as a paragraph */}
          <rect x="1.9" y="21.3" width="6.6" height="6.2" rx="0.25" fill="#fbfeff" opacity="0.96" />
          <g className="sim-bag-label">
            <text x="2.25" y="22.85">Sodium</text>
            <text x="2.25" y="23.95">chloride</text>
            <text x="2.25" y="25.05">0.9%</text>
            <text x="2.25" y="26.65">500 mL</text>
            <path d="M2.25 26.95 h5.9" stroke="#1d3b45" strokeWidth="0.16" opacity="0.45" />
          </g>
          {/* drip chamber and a falling drop */}
          <rect x="4.65" y="32.9" width="1.1" height="3.4" rx="0.4" className="sim-bag-chamber" />
          <circle cx="5.2" cy="34.6" r="0.24" className="sim-bag-drop" />
        </g>

        {/* where a bag goes */}
        <g ref={hookRef} className="sim-hook">
          <circle cx="5.2" cy="17.1" r="2.0" />
        </g>

        {/* the line: a tube from the drip chamber to the cannula, with a sag and a highlight */}
        {lineAttached && (
          <g className={'sim-line' + (flowing ? ' flowing' : '')}>
            <path d="M5.2 36.4 C 6.6 50, 12.6 88, 19 103.4" fill="none" className="sim-line-core" />
            <path d="M5.2 36.4 C 6.6 50, 12.6 88, 19 103.4" fill="none" className="sim-line-hi" />
          </g>
        )}

        {/* where a cannula goes, and the hub once one is in: where a line attaches */}
        <g ref={hubRef} className={'sim-hub' + (cannulaIn ? ' in' : '') + (lineAttached ? ' on' : '')}>
          <circle cx="19" cy="104" r="2.4" className="sim-hub-ring" />
          <path d="M16.9 104 h1.2 M20.4 104 h1.2 M19 101.9 v1.2 M19 104.9 v1.2" className="sim-hub-cross" />
          {/* once a cannula is in, the hub and the dressing are there, not an empty ring */}
          <g className="sim-hub-in">
            {/* the hub wears its gauge's colour, and its width follows the gauge's outside
                diameter. This drawing is schematic - the viewBox is stretched to the bay - so
                the absolute size here means nothing; the ratio between two gauges is real. */}
            <rect
              x={19 - 1.1 * odRatio(CANNULA_GAUGE)}
              y="102.7"
              width={2.2 * odRatio(CANNULA_GAUGE)}
              height={2.6 * odRatio(CANNULA_GAUGE)}
              rx="0.4"
              style={{ '--hub-fill': gaugeOf(CANNULA_GAUGE).hex } as any}
            />
            <path d="M19 105.3 q-1.6 1.4-3.2 3.0" className="sim-hub-tape" />
          </g>
        </g>
      </svg>
    </div>
  );
}
