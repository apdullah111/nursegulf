/* ==========================================================================
   NurseGulf figures  ·  figures.tsx

   The illustration language, written down so a new section can be drawn to
   match without asking anyone.

   THE GRID
     48 x 48 units, origin top-left, nothing outside a 4-unit margin. A figure
     is drawn at one size and scaled by CSS; the stroke never scales with it.

   THE STROKE
     1.5 units, `currentColor`, round cap, round join, no fill on a stroke path.
     Displayed at 88px on a phone and 96px from 820px up, 1.5 units on a 48
     grid lands at about 2.8px — a touch lighter than a 24px Tabler glyph's
     2px, because a large line drawing at that weight reads as a cartoon.

   THE COLOUR
     Two, and only two: the stroke, and one flat accent wash at 12%. No
     gradients, no shadows, no second hue, no per-figure palette. The wash
     marks the one shape the figure is about; if a figure needs two washes it
     is two figures.

   THE DETAIL
     Between four and eight strokes. A figure is a sign, not a drawing: it says
     which state this is, and the sentence underneath says why. If a figure
     needs more than eight strokes to be read, it is the wrong figure.

   THE MOTION
     None by default. The wash may drift 1px over 6s, transform only, so it
     costs no frames; it is off under prefers-reduced-motion. A figure never
     draws itself in on a screen that has already been read.

   WHERE THEY BELONG
     Empty states, and the failed-feed state. Nowhere else: not in a section
     header, not behind a heading, not beside running text, and never inside
     an exam shell. A figure that fills space and says nothing is worse than
     the space.
   ========================================================================== */

type FigProps = { className?: string; size?: number };

const base = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 48 48',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: 'ui-fig' + (className ? ' ' + className : ''),
  'aria-hidden': true,
  focusable: 'false' as const,
});

/** the section has a feed and the feed has nothing in it: a chart with an empty slot */
export function FigEmptyList({ size = 88, className }: FigProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="13" y="9" width="22" height="32" rx="3" />
      <rect x="19" y="5" width="10" height="6" rx="2" />
      <path d="M18 17h12" />
      <path d="M18 22h8" />
      <rect x="18" y="27" width="12" height="7" rx="2" strokeDasharray="3 3" fill="var(--c-accent)" fillOpacity=".14" />
    </svg>
  );
}

/** rows exist, the filters match none of them: the lens holds a cross, not a list */
export function FigNoMatch({ size = 88, className }: FigProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="21" cy="20" r="10" fill="var(--c-accent)" fillOpacity=".14" />
      <path d="M28.5 27.5 38 37" />
      <path d="M21 15.5v9" />
      <path d="M16.5 20h9" />
    </svg>
  );
}

/** the feed itself did not answer: two ends that no longer meet */
export function FigFeedDown({ size = 88, className }: FigProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="24" r="4" />
      <circle cx="36" cy="24" r="4" />
      <path d="M16 24h6" />
      <path d="M26 24h6" />
      <path d="M21 21.5l6 5" />
      <path d="M27 21.5l-6 5" />
    </svg>
  );
}

/** a country with no postings: a pin over ground with nothing on it */
export function FigNoPlace({ size = 88, className }: FigProps) {
  return (
    <svg {...base(size, className)}>
      <path
        d="M24 8c-5 0-9 4-9 9 0 6.5 9 15 9 15s9-8.5 9-15c0-5-4-9-9-9z"
        fill="var(--c-accent)"
        fillOpacity=".14"
      />
      <circle cx="24" cy="17" r="3.2" />
      <path d="M8 38h32" strokeDasharray="1 5" />
    </svg>
  );
}

/** nothing recorded yet: a monitor with a flat trace */
export function FigNoData({ size = 88, className }: FigProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="7" y="11" width="34" height="22" rx="3" />
      <path d="M24 33v5" />
      <path d="M17 40h14" />
      <path d="M12 24h5l3-7 4 13 3-6h9" />
    </svg>
  );
}

export const FIGURES = {
  list: FigEmptyList,
  match: FigNoMatch,
  down: FigFeedDown,
  place: FigNoPlace,
  data: FigNoData,
} as const;

export type FigureName = keyof typeof FIGURES;

/** one call for an empty state: pick the figure by what happened */
export function Figure({ name, size, className }: { name: FigureName } & FigProps) {
  const C = FIGURES[name] || FIGURES.list;
  return <C size={size} className={className} />;
}
