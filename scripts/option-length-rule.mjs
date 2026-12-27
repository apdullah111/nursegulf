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
 * WHAT THE RULE DOES NOT APPLY TO, and why (added 25 Dec 2026, after the case-study queue emptied
 * and 12 items were left that could not be fixed without damaging them). The test applied to each
 * was: could a candidate who knows nothing pick the answer by looking at it? Two forms answered no.
 *
 *   - Label options. When every option is at most LABEL_MAX characters, the options are labels or
 *     values rather than sentences, and a difference of a few characters is the label's length, not
 *     the writer's padding. "The level of consciousness" against "The pupil size" is a 12-character
 *     gap and a 1.86 ratio, and a candidate learns nothing from it: four-word answers are not
 *     systematically right. Lengthening a label to satisfy the floor produces "The pupil size on
 *     both sides", which is padding, which is the defect the rule exists to remove.
 *   - Verbatim spans. A highlight item's options are spans quoted out of its own stem. Their lengths
 *     belong to the vignette, not to the item's authoring, and editing one would change which fact
 *     is being offered rather than how it is written.
 *
 * Neither exemption is a concession: both are the rule's own logic, that length is only a cue where
 * length is a choice. Everything else, including cloze and matrix items whose options are phrases or
 * clauses, stays inside the rule - the format does not decide this, the information does.
 *
 * SECTION_FLOOR 0.40 is the collection limit, not a per-item one. A section is a defect when more
 * than 40% of its items carry the cue, because a candidate samples sections and 40% is well above
 * the rate at which the strategy pays across a whole session.
 */

/** The gap in characters below which two options are the same form. Judgement, see the header. */
export const GAP_FLOOR = 20;

/** The longest-over-shortest ratio at or below which options are the same form. Judgement. */
export const RATIO_FLOOR = 1.5;

/**
 * The longest option length, in characters, at which the options are labels or values rather than
 * sentences. Above this the rule applies whatever the format. Judgement, see the header.
 */
export const LABEL_MAX = 30;

/**
 * Item types whose options are verbatim spans of their own stem, so option length is the source
 * text's and not an authoring choice. Judgement, see the header.
 */
export const SPAN_TYPES = new Set(['highlight']);

/** The share of a section's items that may carry the cue before the section is a defect. */
export const SECTION_FLOOR = 0.4;

/**
 * The share of a population a candidate scores by always picking the longest option, above which the
 * population is a defect. Judgement, see the header.
 *
 * This is the rule's verdict and the per-item test above is its diagnostic, because on 25 Dec 2026
 * the per-item test was green while the cue was wide open. Measured on the bytes the site actually
 * serves that day: the case studies read 0 of 242 failing the per-item rule and 56.4% to a candidate
 * who ignores the question and picks the longest option, against 25% chance. Those items pass because
 * the rule fails only an item whose options are inhomogeneous AND whose key is the unique longest,
 * and those 242 are now homogeneous with the key still the longest, by about 7 characters.
 * Homogeneous and unbiased are not the same property, and the per-item rule measures the first.
 *
 * 0.30 is chance plus five points. It has to pass the bank as it stands (21.5% on the served bytes,
 * worst section 25.7%) and fail the case studies (56.4%), and it does both.
 */
export const AGGREGATE_CEILING = 0.3;

/**
 * The share of a population whose key is the SECOND-longest option, above which the population is a
 * defect. Added 26 Dec 2026, and it exists because AGGREGATE_CEILING above is structurally blind to
 * this cue: it measures what a candidate scores by picking the longest option, and when the key is
 * second-longest the longest option is a distractor, so the reading comes out low and the population
 * passes. Measured that day on a bank the gate called ok: the longest-pick score was 17.7% while the
 * key was the second-longest option in 58.7% of the judged population, 65.7% on the nclex track. A
 * fixed rule that answers six items in ten is a cue, not a nuisance, and no gate was looking at it.
 *
 * 0.40 is chance plus fifteen points. It is the looser of the two targets set for the pass that
 * follows (bank 35%, nclex 40%), because the judgement is per population and nclex is the worse of
 * the two tracks; the bank figure is printed alongside so the stricter number is visible on every
 * build rather than recorded in a message.
 *
 * Rank is measured only on items whose four options have four distinct lengths. A tie makes "the
 * second-longest" ambiguous, and resolving it in the writer's favour is how a tell gets hidden, so
 * tied items are counted and reported rather than judged.
 */
export const SECOND_CEILING = 0.4;

/** The bank-wide second-longest share the pass is aiming at, printed beside the ceiling. */
export const SECOND_TARGET_BANK = 0.35;

/**
 * The population size below which the aggregate is reported and not judged. An eight-item matrix set
 * at 43.8% and a single highlight item at 100% are noise, not a tell; the case studies at 242 are not.
 */
export const AGGREGATE_MIN_POPULATION = 30;

/**
 * The ceiling on the share of a population set aside as tied, added 27 December 2026.
 *
 * WHY THIS EXISTS. The rank limbs judge only items whose four lengths are all different: rankShare
 * sets every tied item aside, so an item can be removed from the judgement by making two options the
 * same length. That makes the second-longest ceiling passable by the method rather than by the work -
 * equalise options, the judged population shrinks, and the share that remains is computed over
 * whatever is left. It is the same defect as a check that reads a field nobody writes: green because
 * it is not looking.
 *
 * AND A TIE IS NOT SILENT. On 26 December 2026, 209 of the 330 tied items had their key in the
 * longest-tied group - 63.3%, against 50% for a two-way tie at the top - so a reader can still gain on
 * a tied item by picking among the longest. A tied item is therefore roughly as exploitable as a
 * second-longest one, which is why the cap is the same 25% as chance rather than something looser:
 * once a quarter of a population is outside the judgement, the remaining three quarters cannot be
 * said to represent it.
 */
export const TIED_CEILING = 0.25;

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
export function judge(options, key, { gapFloor = GAP_FLOOR, ratioFloor = RATIO_FLOOR, itemType = 'mcq' } = {}) {
  const s = spread(options);
  const keyLen = s.lens[key];
  if (!Number.isInteger(key) || keyLen === undefined) return { fails: false, reason: 'no-key', spread: s };
  if (SPAN_TYPES.has(itemType)) return { fails: false, reason: 'verbatim-spans', spread: s };
  if (s.longest <= LABEL_MAX) return { fails: false, reason: 'label-options', spread: s };
  const longestIndices = s.lens.map((n, i) => (n === s.longest ? i : -1)).filter((i) => i >= 0);
  const keyIsUniqueLongest = longestIndices.length === 1 && longestIndices[0] === key;
  if (!keyIsUniqueLongest) {
    return { fails: false, reason: longestIndices.includes(key) ? 'key-tied-longest' : 'key-not-longest', spread: s };
  }
  if (homogeneous(options, { gapFloor, ratioFloor })) return { fails: false, reason: 'homogeneous', spread: s };
  return { fails: true, reason: 'cue', spread: s };
}

/**
 * What a candidate scores on a population by always picking the longest option.
 *
 * `entries` are `{ lens, key }` pairs: `lens` the per-option character length, `key` the index of the
 * single correct option. Ties are why this returns three numbers rather than one. When several options
 * share the longest length, "pick the longest" is not a single strategy, so both readings are
 * measured - `random` breaks the tie at random among the longest (a blind pick scores 1/n of a hit on
 * such an item) and `earliest` takes the first of them, which is what a reader scanning left to right
 * does. The verdict uses whichever is worse, so the choice of tie rule can never be the thing that
 * hides a tell.
 *
 * Items whose four options are all the same length are counted in `flat` and left out of the score.
 * There is no longest option to pick on such an item, so the strategy does not apply, and counting it
 * as a hit would measure which position the key sits in rather than how long it is: on 25 Dec 2026,
 * 16 of the 62 cloze items were flat, and including them read the earliest-tie figure at 32.3% where
 * the length cue itself is 28.3%. Position is a real tell, but it is a different one and it has its
 * own check (check-option-positions.mjs); folding it in here would make this number unfixable by
 * editing option lengths.
 */
export function longestShare(entries) {
  let n = 0;
  let flat = 0;
  let random = 0;
  let earliest = 0;
  for (const { lens, key } of entries) {
    if (!Array.isArray(lens) || !lens.length || !Number.isInteger(key)) continue;
    const longest = Math.max(...lens);
    const tied = lens.map((len, i) => (len === longest ? i : -1)).filter((i) => i >= 0);
    if (tied.length === lens.length) { flat += 1; continue; }
    n += 1;
    if (!tied.includes(key)) continue;
    random += 1 / tied.length;
    if (tied[0] === key) earliest += 1;
  }
  if (!n) return { n: 0, flat, random: 0, earliest: 0, worst: 0 };
  const r = random / n;
  const e = earliest / n;
  return { n, flat, random: r, earliest: e, worst: Math.max(r, e) };
}

/**
 * The aggregate verdict for a population, from its `longestShare` and the chance rate for its option
 * count. A population under AGGREGATE_MIN_POPULATION is not judged either way, and says so: `over`
 * still reports what it measured, `judges` is false, so a small population can never fail a build on
 * its own but also cannot pass one silently.
 */
export function aggregateVerdict(share, { ceiling = AGGREGATE_CEILING, minPopulation = AGGREGATE_MIN_POPULATION, chance = 0.25 } = {}) {
  if (!share || !share.n) return { judges: false, fails: false, over: false, reason: 'empty', chance };
  const over = share.worst > ceiling;
  if (share.n < minPopulation) return { judges: false, fails: false, over, reason: 'population-too-small', chance };
  return { judges: true, fails: over, over, reason: over ? 'over-ceiling' : 'inside-ceiling', chance };
}

/** Items that must change to bring a section of `items` at `failing` down to `floor`. */
export function queueFor(items, failing, floor = SECTION_FLOOR) {
  return Math.max(0, failing - Math.floor(floor * items));
}

/**
 * The rank of the key among its options, over a population: how often the key is the longest option,
 * the second-longest, the third and the shortest. This is the reading AGGREGATE_CEILING cannot give,
 * because a population can pass that ceiling with the key second-longest in most of its items.
 *
 * Items whose four options are all the same length (`flat`) and items with a tie anywhere in the
 * lengths (`tied`) are counted and left out of the shares, for the reason SECOND_CEILING gives.
 */
export function rankShare(entries) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let n = 0;
  let flat = 0;
  let tied = 0;
  let tiedKey = 0;
  let tiedKeyLongest = 0;
  for (const { lens, key } of entries || []) {
    if (!Array.isArray(lens) || !lens.length || !Number.isInteger(key)) continue;
    const distinct = new Set(lens);
    if (distinct.size === 1) { flat += 1; continue; }
    if (distinct.size !== lens.length) {
      tied += 1;
      // A tie is set aside from the ranks because rank is a convention on it, but the tie is not
      // nothing: an item whose key sits in the longest-tied group is answerable by picking among the
      // longest, and on 26 Dec 2026 that was 209 of the 330 tied items, 63.3% against 50% for a
      // two-way tie at the top. Counting it here is what lets the table print it rather than imply
      // the set-aside items are silent.
      if (lens.filter((x) => x === lens[key]).length > 1) {
        tiedKey += 1;
        if (lens[key] === Math.max(...lens)) tiedKeyLongest += 1;
      }
      continue;
    }
    n += 1;
    counts[1 + lens.filter((x) => x < lens[key]).length] += 1;
  }
  if (!n) return { n: 0, flat, tied, tiedKey, tiedKeyLongest, share: { longest: 0, second: 0, third: 0, shortest: 0 }, second: 0, chance: 0.25 };
  const share = { longest: counts[4] / n, second: counts[3] / n, third: counts[2] / n, shortest: counts[1] / n };
  return { n, flat, tied, tiedKey, tiedKeyLongest, counts, share, second: share.second, chance: 0.25 };
}

/**
 * The verdict on a population's second-longest share. Same shape as `aggregateVerdict`, so the two
 * limbs report and fail in the same way and a small population is reported rather than judged.
 */
export function secondVerdict(rank, { ceiling = SECOND_CEILING, minPopulation = AGGREGATE_MIN_POPULATION } = {}) {
  const n = rank ? rank.n : 0;
  const four = rank ? n + (rank.tied || 0) + (rank.flat || 0) : 0;
  if (!four) return { judges: false, fails: false, over: false, reason: 'empty', chance: 0.25, n, four };
  const over = rank.second > ceiling;
  if (n < minPopulation) {
    // A POPULATION TOO SMALL AND A POPULATION SHRUNK BELOW THE FLOOR ARE NOT THE SAME FACT, and until
    // 27 December 2026 both came back `judges: false, fails: false` - reported, never failed. That is
    // the hole: a section can pass by having its judged items removed, and the gate says "reported"
    // while the cue is untouched. So a population big enough to judge (four >= the floor) whose judged
    // count has fallen under it now FAILS. A genuinely small section - one whose whole four-option
    // population is under the floor - still reports rather than judges, because there is nothing there
    // to judge and a permanent red for being small teaches people to ignore red.
    if (four >= minPopulation) {
      return { judges: true, fails: true, over, reason: 'judged-population-below-floor', chance: 0.25, n, four };
    }
    return { judges: false, fails: false, over, reason: 'population-too-small', chance: 0.25, n, four };
  }
  return { judges: true, fails: over, over, reason: over ? 'over-ceiling' : 'inside-ceiling', chance: 0.25, n, four };
}

/**
 * The verdict on how much of a population has been set aside as tied. Absolute, not ratcheted: the
 * share of a section that escapes judgement is a property of the section, not a trend, so it fails
 * whenever it is over the ceiling rather than only when it has risen since a baseline was written.
 */
export function tiedVerdict(rank, { ceiling = TIED_CEILING } = {}) {
  const four = rank ? (rank.n || 0) + (rank.tied || 0) + (rank.flat || 0) : 0;
  if (!four) return { judges: false, fails: false, share: 0, ceiling, reason: 'empty' };
  const share = (rank.tied || 0) / four;
  return { judges: true, fails: share > ceiling, share, ceiling, four, reason: share > ceiling ? 'ties-over-ceiling' : 'ties-inside-ceiling' };
}
