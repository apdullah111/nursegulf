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
};

export function Bay({ bagRef, hookRef, hubRef, bagAttached, lineAttached, flowing }: Props) {
  return (
    <div className="sim-bay">
      <img className="sim-bay-photo" src={bayPhoto} alt="" draggable={false} />
      {/* the chest, breathing: a clipped second copy of the same photograph */}
      <img className="sim-bay-photo sim-bay-breath" src={bayPhoto} alt="" aria-hidden="true" draggable={false} />

      <svg className="sim-svg" viewBox="0 0 100 125" preserveAspectRatio="none" aria-hidden="true">
        {/* IV pole: ours, not the photograph's, because the learner has to hang things on it */}
        <g className="sim-pole">
          <rect x="3.2" y="27" width="0.55" height="71" rx="0.3" />
          <path d="M3.5 27 h5.2 a0.9 0.9 0 0 1 0 1.8 h-5.2" />
          <ellipse cx="3.47" cy="97.2" rx="3.2" ry="0.7" className="sim-pole-foot" />
        </g>

        {/* the bag, when one is hung */}
        <g ref={bagRef} className={'sim-bag' + (bagAttached ? ' on' : '')}>
          <rect x="6.4" y="29.2" width="6.6" height="11.4" rx="1.1" className="sim-bag-body" />
          <rect x="6.4" y="29.2" width="6.6" height="4.4" rx="1.1" className="sim-bag-fluid" />
          <path d="M9.7 40.6 v3.4" className="sim-bag-drop" />
        </g>

        {/* where a bag goes */}
        <g ref={hookRef} className="sim-hook">
          <circle cx="8.6" cy="27.9" r="1.9" />
        </g>

        {/* the line, from the bag down to the cannula in his hand */}
        {lineAttached && (
          <path
            className={'sim-line' + (flowing ? ' flowing' : '')}
            d="M9.7 44 C 11 54, 17 68, 26.5 78.5"
            fill="none"
          />
        )}

        {/* the cannula hub on the back of his hand: where a line attaches */}
        <g ref={hubRef} className={'sim-hub' + (lineAttached ? ' on' : '')}>
          <circle cx="26.5" cy="78.5" r="2.1" />
        </g>
      </svg>
    </div>
  );
}
