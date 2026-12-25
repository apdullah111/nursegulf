/* ==========================================================================
   ICU simulator · ItemArt.tsx

   The objects on the shelf, drawn.

   A nurse recognises these by silhouette before reading a word: the taper and
   break ring of a glass ampoule, the hanger and the meniscus of a bag, the drip
   chamber and the roller clamp of a giving set. Everything here is flat fill
   with no gradients and no fine detail, because the tile is 26 by 38 CSS pixels
   and only the shape survives at that size.

   Colour on the label panel is the user-applied class colour from
   inventory.ts, read there from ISO 26825:2008. It means what it means there,
   it is not decoration, and it is a second check behind the written name. A
   fluid or a device carries no class colour under that standard, so those are
   passed fill={null} and the panel stays neutral.

   No manufacturer branding, no invented batch numbers, no invented wording:
   the printed lines on a label are drawn as lines, not as text, and the name,
   the strength and the class are the interface's job, not the artwork's.
   ========================================================================== */

type Props = {
  form: string;
  /** the class colour for the label panel, or null where the standard assigns none */
  fill?: string | null;
  /** the ink that reads on that colour */
  ink?: string;
  /** ISO 26825: antagonists and reversals carry white diagonal stripes */
  stripes?: boolean;
  /** ISO 26825: adrenaline is a violet name reversed out of a black bar */
  rev?: boolean;
  /** the bag's nominal volume, so a 250 mL bag is not drawn as a 500 mL one */
  ml?: number;
};

const GLASS = 'rgba(206,228,236,.22)';
const GLASS_EDGE = 'rgba(206,228,236,.62)';
const SHINE = 'rgba(255,255,255,.5)';
const METAL = '#9aa8ac';
const METAL_HI = '#cfd9dd';
const FLUID = 'rgba(150,198,214,.42)';
const MENISCUS = 'rgba(222,246,255,.85)';
const TUBING = 'rgba(196,222,232,.85)';

/** the forms this file draws; anything else keeps its plain container */
export const ART_FORMS = ['ampoule', 'IV bag', 'giving set'];
export const hasArt = (form: string) => ART_FORMS.includes(form);

/** "4 mg in 250 mL (16 mcg/mL)" -> 250, "500 mL" -> 500 */
export const mlOf = (strength?: string) => {
  const m = /(\d+)\s*mL/.exec(strength || '');
  return m ? parseInt(m[1], 10) : undefined;
};

export function ItemArt({ form, fill, ink = '#0b1a1f', stripes, rev, ml }: Props) {
  if (!hasArt(form)) return null;
  const panel = fill || 'rgba(238,243,245,.94)';
  const panelInk = fill ? ink : '#1b2a30';

  if (form === 'ampoule') {
    /* a 1 mL glass ampoule: body, a waist you break, the coloured ring on the
       neck, and the label wrapped round the body */
    return (
      <svg viewBox="0 0 32 46" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
        <path d="M13.4 6.4 h5.2 v7.2 l1.3 7.4 h-7.8 l1.3-7.4 z" fill={GLASS} stroke={GLASS_EDGE} strokeWidth=".7" strokeLinejoin="round" />
        <rect x="13.6" y="5.2" width="4.8" height="2.2" rx="1" fill={GLASS} stroke={GLASS_EDGE} strokeWidth=".6" />
        <path d="M11.4 21 h9.2 v15.4 a3.2 3.2 0 0 1 -3.2 3.2 h-2.8 a3.2 3.2 0 0 1 -3.2 -3.2 z" fill={GLASS} stroke={GLASS_EDGE} strokeWidth=".7" strokeLinejoin="round" />
        <path d="M12.5 22.4 v13.6" stroke={SHINE} strokeWidth=".8" strokeLinecap="round" />
        {/* the break ring at the neck, in the class colour */}
        <rect x="13.9" y="15.4" width="4.2" height="2" rx=".6" fill={panel} />
        {/* the label round the body */}
        <rect x="11.4" y="23.6" width="9.2" height="9.8" fill={panel} />
        {stripes && [0, 1, 2, 3].map((i) => (
          <path key={i} d={`M11.4 ${25.4 + i * 2.4} l9.2 -1.6`} stroke="rgba(255,255,255,.85)" strokeWidth="1.1" />
        ))}
        {rev && <rect x="11.4" y="23.6" width="9.2" height="4.9" fill="rgba(0,0,0,.85)" />}
        <path d={`M12.8 27.4 h6.4 M12.8 29.4 h4.6 M12.8 31.4 h5.6`} stroke={rev ? '#ffffff' : panelInk} strokeWidth=".55" strokeLinecap="round" opacity=".75" />
        <path d="M20.9 25.6 h1.4 M20.9 34 h1.4" stroke={GLASS_EDGE} strokeWidth=".5" strokeLinecap="round" />
      </svg>
    );
  }

  if (form === 'IV bag') {
    /* a bag on a hanger: the loop, the shoulder, the fluid with a meniscus that
       sits where the level is, the printed panel, graduations, and the port the
       giving set spikes into. A 250 mL bag is drawn narrower and fuller-looking
       than a 500 mL one. */
    const big = (ml ?? 500) >= 500;
    const x0 = big ? 6.4 : 8.8;
    const x1 = big ? 25.6 : 23.2;
    const w = x1 - x0;
    const top = 9.2;
    const bot = 40.6;
    const fluidTop = big ? 19.4 : 17.2;
    const panelW = Math.min(10.6, w - 3);
    const px = (x0 + x1) / 2 - panelW / 2;
    return (
      <svg viewBox="0 0 32 46" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
        {/* the hanger */}
        <path d={`M${16 - 2.6} ${top} v-3.2 a2.6 2.6 0 0 1 5.2 0 v3.2`} fill="none" stroke={METAL} strokeWidth="1.3" strokeLinecap="round" />
        {/* the bag */}
        <rect x={x0} y={top} width={w} height={bot - top} rx="2.8" fill={GLASS} stroke={GLASS_EDGE} strokeWidth=".7" />
        {/* the fluid and the meniscus that moves as the level falls */}
        <path d={`M${x0 + 0.9} ${fluidTop} q${w / 4} -1.1 ${w / 2} 0 q${w / 4} 1.1 ${w / 2 - 1.8} 0 v${bot - fluidTop - 2.6} a2 2 0 0 1 -2 2 h${-(w - 3.8)} a2 2 0 0 1 -2 -2 z`} fill={FLUID} />
        <path d={`M${x0 + 0.9} ${fluidTop} q${w / 4} -1.1 ${w / 2} 0 q${w / 4} 1.1 ${w / 2 - 1.8} 0`} fill="none" stroke={MENISCUS} strokeWidth=".8" />
        {/* the printed panel */}
        <rect x={px} y={fluidTop + 4} width={panelW} height={11} fill={panel} />
        {stripes && [0, 1, 2, 3].map((i) => (
          <path key={i} d={`M${px} ${fluidTop + 5.6 + i * 2.6} l${panelW} -1.7`} stroke="rgba(255,255,255,.85)" strokeWidth="1.1" />
        ))}
        {rev && <rect x={px} y={fluidTop + 4} width={panelW} height="5.5" fill="rgba(0,0,0,.85)" />}
        <path d={`M${px + 1.4} ${fluidTop + 8.4} h${panelW - 3.2} M${px + 1.4} ${fluidTop + 10.6} h${panelW - 4.6} M${px + 1.4} ${fluidTop + 12.8} h${panelW - 3.8}`} stroke={rev ? '#ffffff' : panelInk} strokeWidth=".55" strokeLinecap="round" opacity=".75" />
        {/* graduations down the left edge */}
        <path d={`M${x0 + 1.6} ${fluidTop + 4.6} h1.8 M${x0 + 1.6} ${fluidTop + 7.6} h2.8 M${x0 + 1.6} ${fluidTop + 10.6} h1.8`} stroke={GLASS_EDGE} strokeWidth=".5" strokeLinecap="round" />
        {/* the eyelet and the port */}
        <circle cx="16" cy={top + 2.4} r=".9" fill="rgba(6,14,18,.5)" />
        <rect x="14.7" y={bot} width="2.6" height="3.6" rx=".7" fill={METAL} />
        <rect x="15.1" y={bot + 2.6} width="1.8" height="1.4" rx=".5" fill={METAL_HI} />
      </svg>
    );
  }

  /* giving set: the spike, the drip chamber with a drop falling through it, the
     tubing, the roller clamp you use to set the rate, and the luer at the end */
  return (
    <svg viewBox="0 0 32 46" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <path d="M14.7 1.8 h2.6 l-.6 6.6 h-1.4 z" fill={METAL} />
      <rect x="12.2" y="8.2" width="7.6" height="10" rx="2.6" fill={GLASS} stroke={GLASS_EDGE} strokeWidth=".7" />
      <path d="M13.6 9.6 v4.4" stroke={SHINE} strokeWidth=".8" strokeLinecap="round" />
      <circle cx="16" cy="15" r=".95" fill="rgba(205,238,250,.8)" />
      <path d="M16 18.2 C16 24.4 6.2 23.6 6.2 30.6 C6.2 37.6 23.4 34.6 23.4 41.4" fill="none" stroke={TUBING} strokeWidth="1.7" strokeLinecap="round" />
      <g transform="rotate(-20 6.2 30)">
        <rect x="3.2" y="27.4" width="6" height="5" rx="1.1" fill={METAL} stroke="rgba(0,0,0,.32)" strokeWidth=".5" />
        <rect x="4.4" y="28.9" width="3.6" height="1.8" rx=".9" fill={METAL_HI} />
      </g>
      <rect x="21.2" y="41.2" width="5.6" height="3.4" rx="1" fill={METAL} stroke="rgba(0,0,0,.3)" strokeWidth=".5" />
      <rect x="24.6" y="41.9" width="2.2" height="2" rx=".6" fill={METAL_HI} />
    </svg>
  );
}
