/**
 * The rule that decides whether a multiple-choice item can be answered by measuring its options.
 *
 * The cue: a writer who knows the material writes the key as a full sentence and pads the
 * distractors, so the key is the longest option far more often than chance. Measured on
 * `public/bank` at `9e7a8598`, the key is the unique longest option in 89.0% of single-answer
 * items, and 94.6% in the interview bank. A candidate who always picks the longest string wins on
 * those items without reading the stem.
 *
 * Why a band alone is not the rule. An item whose four options are the same form already carries no
 * length signal, and padding it to match makes it wrong rather than fair: "180 mg" cannot be
 * lengthened without becoming a different dose, and "Stage 1" cannot be lengthened at all. So the
 * rule has two limbs and both must hold before an item is counted as failing:
 *
 *   1. the options are NOT homogeneous in form, meaning the longest is more than RATIO_FLOOR times
 *      the shortest, or the gap between them is more than GAP_FLOOR characters; and
 *   2. the key IS the unique longest option.
 *
 * The homogeneity limb is what exempts value answers without an exemption list: a dose, a rate, a
 * pain score, a stage label or a drug name sits at a gap of 0 to 3 characters, so it is exempt
 * because of what it is, not because someone named it. The bank writer's eight items in the merged
 * 242 are exactly this class, and all eight pass under the rule as written.
 *
 * The two floors are judgements, not measurements, and they live here as named constants so they
 * can move once without touching the rule. RATIO_FLOOR 1.5 is loose on purpose: length is not a
 * linear cue, and a 1.4 ratio is not something a candidate measures. GAP_FLOOR 20 covers the case
 * the ratio alone misses: a 120-character key against 88-character distractors is a 1.36 ratio, and
 * a 32-character gap is visible without measuring anything. With no gap floor the queue on
 * `9e7a8598` is 1,045 items; at 20 characters it is 1,092.
 *
 * SECTION_FLOOR 0.40 is the collection limit, not a per-item one. A section is a defect when more
 * than 40% of its items carry the cue, because a candidate samples sections and 40% is well above
 * the rate at which the strategy pays across a whole session.
 */

/** The gap in characters below which two options are the same form. Judgement, see the header. */
export const GAP_FLOOR = 20;

/** The longest-over-shortest ratio at or below which options are the same form. Judgement. */
export const RATIO_FLOOR = 1.5;

/** The share of a section's items that may carry the cue before the section is a defect. */
export const SECTION_FLOOR = 0.4;

/** Character lengths and their spread for a set of options. Empty options count as 0 characters. */
export function spread(options) {
  const lens = (options || []).map((o) => String(o ?? '').trim().length);
  if (!lens.length) return { lens, longest: 0, shortest: 0, gap: 0, ratio: 1 };
  const longest = Math.max(...lens);
  const shortest = Math.min(...lens);
  return { lens, longest, shortest, gap: longest - shortest, ratio: shortest === 0 ? Infinity : longest / shortest };
}

/** True when the options are the same form, so length carries no signal. */
export function homogeneous(options, { gapFloor = GAP_FLOOR, ratioFloor = RATIO_FLOOR } = {}) {
  const s = spread(options);
  return !(s.ratio > ratioFloor || s.gap > gapFloor);
}

/**
 * The rule, in one place. `key` is the index of the single correct option.
 * Returns why an item does or does not count, so a queue can be explained item by item.
 */
export function judge(options, key, { gapFloor = GAP_FLOOR, ratioFloor = RATIO_FLOOR } = {}) {
  const s = spread(options);
  const keyLen = s.lens[key];
  if (!Number.isInteger(key) || keyLen === undefined) return { fails: false, reason: 'no-key', spread: s };
  const longestIndices = s.lens.map((n, i) => (n === s.longest ? i : -1)).filter((i) => i >= 0);
  const keyIsUniqueLongest = longestIndices.length === 1 && longestIndices[0] === key;
  if (!keyIsUniqueLongest) {
    return { fails: false, reason: longestIndices.includes(key) ? 'key-tied-longest' : 'key-not-longest', spread: s };
  }
  if (homogeneous(options, { gapFloor, ratioFloor })) return { fails: false, reason: 'homogeneous', spread: s };
  return { fails: true, reason: 'cue', spread: s };
}

/** Items that must change to bring a section of `items` at `failing` down to `floor`. */
export function queueFor(items, failing, floor = SECTION_FLOOR) {
  return Math.max(0, failing - Math.floor(floor * items));
}
