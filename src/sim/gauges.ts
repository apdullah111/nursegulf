/*
  Peripheral cannula gauges, their colours and their sizes.

  Colour by gauge is not styling and it is not a convention of this project. ISO 10555-5:2013
  (Intravascular catheters - sterile and single-use catheters - Part 5: Over-needle peripheral
  catheters) requires it in clause 4.3.1: "The catheter unit shall be colour coded in accordance
  with Table 1 to indicate the nominal outside diameter of the catheter tube", and 4.4(c)
  requires the colour code on the primary package. The names and diameter ranges below are that
  Table 1, row for row. Cross-checked against a manufacturer's technical data sheet for the same
  product family (BD Venflon Pro Safety, EMEA TDS rev 03), which lists 22G blue, 20G pink,
  18G green, 17G white, 16G grey, 14G orange - the same mapping.

  What is sourced is the mapping. What is rendered is the hue: the standard's suggested colour
  references for opaque hubs sit in its informative Annex B, which the sample copy available
  here does not include, and a manufacturer's pigment code ("PP Color Concentrate 14320 Pink")
  is not a colour anyone can check. So each name below is drawn in a hue this interface chose
  for it, and the name is the standard's word.

  Size: two gauges must never look the same size. The honest quantity for that is the outside
  diameter, which the standard fixes as a range per gauge; the hub's own width is not in the
  standard. So anything drawn scales by the middle of the actual range against a 20 G, and the
  ratio between two gauges is real even where the absolute scale of a drawing is schematic.
*/

export type GaugeSpec = {
  gauge: number;
  /** the standard's nominal outside diameters for this row, mm */
  nominalMm: number[];
  /** the standard's range of actual outside diameter for this row, mm */
  minMm: number;
  maxMm: number;
  /** the standard's colour name, verbatim */
  colour: string;
  /** the rendering of that name in this interface, not a measured reference */
  hex: string;
};

/** ISO 10555-5:2013 Table 1 - colour coding and corresponding sizes of catheter. */
export const ISO_10555_5_TABLE_1: GaugeSpec[] = [
  { gauge: 26, nominalMm: [0.6], minMm: 0.55, maxMm: 0.649, colour: 'Violet', hex: '#7a5aa8' },
  { gauge: 24, nominalMm: [0.7], minMm: 0.65, maxMm: 0.749, colour: 'Yellow', hex: '#e8c33a' },
  { gauge: 22, nominalMm: [0.8, 0.9], minMm: 0.75, maxMm: 0.949, colour: 'Deep blue', hex: '#2f5fa8' },
  { gauge: 20, nominalMm: [1.0, 1.1], minMm: 0.95, maxMm: 1.149, colour: 'Pink', hex: '#e07a9e' },
  { gauge: 18, nominalMm: [1.2, 1.3], minMm: 1.15, maxMm: 1.349, colour: 'Deep green', hex: '#1f7a4d' },
  { gauge: 17, nominalMm: [1.4, 1.5], minMm: 1.35, maxMm: 1.549, colour: 'White', hex: '#f2f4f5' },
  { gauge: 16, nominalMm: [1.6, 1.7, 1.8], minMm: 1.55, maxMm: 1.849, colour: 'Medium grey', hex: '#9aa3a8' },
  { gauge: 14, nominalMm: [1.9, 2.0, 2.1, 2.2], minMm: 1.85, maxMm: 2.249, colour: 'Orange', hex: '#e08a3c' },
  { gauge: 13, nominalMm: [2.3, 2.4, 2.5], minMm: 2.25, maxMm: 2.549, colour: 'Red', hex: '#c0392b' },
  { gauge: 12, nominalMm: [2.6, 2.7, 2.8], minMm: 2.55, maxMm: 2.849, colour: 'Pale blue', hex: '#8fc3dd' },
  { gauge: 10, nominalMm: [3.3, 3.4], minMm: 3.25, maxMm: 3.549, colour: 'Light brown', hex: '#a9825f' },
];

export function gaugeOf(gauge: number): GaugeSpec {
  const g = ISO_10555_5_TABLE_1.find((x) => x.gauge === gauge);
  if (!g) throw new Error(`no ISO 10555-5 row for ${gauge} G`);
  return g;
}

/** the middle of the actual outside-diameter range for this gauge, mm */
export const odMm = (gauge: number) => {
  const g = gaugeOf(gauge);
  return (g.minMm + g.maxMm) / 2;
};

/** how much bigger this gauge is than the reference one, by outside diameter */
export const odRatio = (gauge: number, ref = 20) => odMm(gauge) / odMm(ref);

/* Which gauge the cupboard has put in. Kept here, beside the table it comes from, because the
   fluid object asks this question and the engine is not allowed to know about gauges. */
let chosenGauge = 20;
export const cannulaGauge = () => chosenGauge;
export const setCannulaGauge = (g: number) => { gaugeOf(g); chosenGauge = g; };

/* Flow through a cannula falls with the fourth power of its internal radius
   (Hagen-Poiseuille: Q = pi*dP*r^4 / 8*eta*L, and the cannula is the narrowest part of the
   line, so the rest of the set can be treated as wide). The standard's table gives OUTSIDE
   diameter, not bore, so this uses OD as the proxy: the ratio between two gauges of the same
   make is close to the ratio of their bores, but it is a proxy and is stated as one. */

/* What the choice is worth, measured on the septic case at handover MAP 54 HR 138 lactate 3.8,
   a nurse hanging 500 mL bags and stopping at 30 mL/kg:
     20 G: MAP reaches 65 at 5.9 min. At 5 min, MAP 61, HR 130, lactate 3.7, 1,250 mL in.
     22 G: MAP reaches 65 at 14.4 min. At 5 min, MAP 48, HR 146, lactate 3.8, 537 mL in.
   The 22 G patient is hypotensive for longer than the 20 G patient takes to be resuscitated.
   Two limits on that table, both making the 22 G column OPTIMISTIC rather than pessimistic:
   the harness hangs the next bag with a 15 s gap and no walk to the shelf, and it stops giving
   at 30 mL/kg, so the narrow-gauge arm is still catching up when the wide one has finished. */
export const flowFactor = (gauge: number, ref = 20) => Math.pow(odMm(gauge) / odMm(ref), 4);
