/**
 * One place for the numbers and the palette the whole scene shares.
 * Timings follow the brief: float 5-9s, slow rotation 12-25s, heartbeat 3-5s.
 */
export const PALETTE = {
  teal: 0x139487,
  tealBright: 0x2dd4bf,
  blue: 0xdceeF2,
  navy: 0x153b50,
  ink: 0x070d10,
};

/** tissue colours: what the anatomy actually looks like, not the UI accent */
export const ANATOMY = {
  myocardium: 0x7d1d24,
  atrium: 0xa8444c,
  artery: 0xbb5a63,
  pulmonaryArtery: 0x3f6ea8,
  vein: 0x5a4a8c,
  valve: 0xd8c9b2,
  kidneyCortex: 0xa8403c,
  kidneyCapsule: 0xb9534a,
  kidneyMedulla: 0x8e3438,
  kidneyPapilla: 0xd69a86,
  kidneyCalyx: 0xe2d0b4,
  kidneyPelvis: 0xd6c0a0,
  ureter: 0xcbbda4,
  kidneyHilum: 0xbfa791,
  lungParenchyma: 0xe89a92,
  lungLobe: 0xdd8f88,
  airway: 0xe6dbcb,
  cartilage: 0xd8cab3,
  lungHilum: 0xb79b85,
  vesselPale: 0xc9b9a4,
};

export const TIMING = {
  float: 7.4,
  rotate: 19,
  beat: 4.2,
  ecgScroll: 0.22,
  parallax: 0.5,
  parallaxEase: 0.055,
};

/** quality tiers: 0 high, 1 mid, 2 low */
export type Density = {
  particles: number;
  links: number;
  dpr: number;
  antialias: boolean;
  objects: number;
  rungs: number;
  ecg: boolean;
};

export const DENSITY: Density[] = [
  { particles: 230, links: 46, dpr: 2, antialias: true, objects: 3, rungs: 26, ecg: true },
  { particles: 120, links: 20, dpr: 1.5, antialias: false, objects: 3, rungs: 18, ecg: true },
  { particles: 56, links: 0, dpr: 1, antialias: false, objects: 2, rungs: 12, ecg: false },
];
