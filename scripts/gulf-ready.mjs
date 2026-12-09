/**
 * The Gulf Ready verdict: turning one finished sitting into a statement that can be defended.
 *
 * What this file refuses to do, on purpose, and why.
 *
 * The SNLE passes at 500 on a 200-800 reporting scale (SCFHS, SNLE Applicant Guide 2024), and
 * SCFHS publishes no raw-percentage equivalent. The NCLEX passes at 0.00 logits for the RN and
 * -0.18 for the PN (NCSBN, effective through 31 March 2029), and a logit is a position on an
 * ability scale that cannot be computed from a practice score at all. So no practice sitting can be
 * converted into a predicted exam score or a probability of passing, and anything that looks like
 * one would be invented. docs/gulf-ready-pass-standard.md carries the sources and the reasoning.
 *
 * What it does instead is measure, and say how sure it is:
 *   - each blueprint section's score, with the section's published weight beside it;
 *   - a composite weighted by the published blueprint, which is the only single number the
 *     blueprint actually supports;
 *   - a 95% interval on that composite, so a short sitting is reported as unable to place anyone
 *     rather than as a confident verdict;
 *   - a band that is NurseGulf's own, labelled as ours in the same breath, with the reason it sits
 *     where it does.
 *
 * Nothing here is random and nothing here reads a clock, so the same sitting always produces the
 * same report. scripts/gulf-ready-test.mjs proves the arithmetic, proves a short sitting is refused
 * a placement, and proves the band boundaries land where the doc says they do.
 */

/* The published weights, in the regulators' own units.
   Gulf: SCFHS SNLE Applicant Guide 2024, blueprint (20/40/30/10).
   NCLEX: 2026 NCLEX-RN Test Plan, midpoint of each published Client Needs range. */
export const BLUEPRINT = {
  gulf: [
    { id: 'adult', name: 'Adult nursing', weight: 40 },
    { id: 'maternal_child', name: 'Maternal-child nursing', weight: 30 },
    { id: 'fundamentals', name: 'Nursing fundamentals', weight: 20 },
    { id: 'management', name: 'Management and leadership', weight: 10 },
  ],
  nclex: [
    { id: 'management_of_care', name: 'Management of Care', weight: 18 },
    { id: 'pharmacology', name: 'Pharmacological and Parenteral Therapies', weight: 16 },
    { id: 'physiological_adaptation', name: 'Physiological Adaptation', weight: 14 },
    { id: 'safety_infection', name: 'Safety and Infection Prevention and Control', weight: 13 },
    { id: 'reduction_risk', name: 'Reduction of Risk Potential', weight: 12 },
    { id: 'health_promotion', name: 'Health Promotion and Maintenance', weight: 9 },
    { id: 'basic_care', name: 'Basic Care and Comfort', weight: 9 },
    { id: 'psychosocial', name: 'Psychosocial Integrity', weight: 9 },
  ],
};

/* NurseGulf's bands. Not the regulators' pass marks: ours, stated as ours. */
export const BANDS = {
  ready: 75,       // composite at or above this, with no measured section below `section`
  borderline: 65,  // composite at or above this is borderline
  section: 65,     // the floor no section may sit under for a clean "ready"
  minItems: 30,    // below this, no band at all: the interval is wider than the gap between bands
};

const Z = 1.96;

/** Wilson score interval for k of n. Chosen over the textbook normal approximation because a
    section with 12 items and 9 right is exactly the case where the simple interval lies. */
export function wilson(k, n, z = Z) {
  if (!n || n <= 0) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

const pct = (x) => Math.round(x * 1000) / 10; // one decimal, 0-100

/**
 * Build the report.
 *
 * rows: [{ section, topic, correct }] - one row per item in the sitting, already scored by the
 *       caller with the bank's own answer checker, so this file never re-implements SATA rules.
 */
export function buildReadyReport({ track = 'gulf', rows = [], blueprint } = {}) {
  const plan = blueprint || BLUEPRINT[track] || BLUEPRINT.gulf;
  const byId = new Map(plan.map((s) => [s.id, s]));

  const buckets = new Map(plan.map((s) => [s.id, { total: 0, correct: 0, topics: new Map() }]));
  const other = { total: 0, correct: 0 };
  for (const r of rows) {
    const b = buckets.get(r.section);
    if (!b) { other.total += 1; if (r.correct) other.correct += 1; continue; }
    b.total += 1;
    if (r.correct) b.correct += 1;
    const t = b.topics.get(r.topic || 'unfiled') || { total: 0, correct: 0 };
    t.total += 1;
    if (r.correct) t.correct += 1;
    b.topics.set(r.topic || 'unfiled', t);
  }

  const sections = plan.map((s) => {
    const b = buckets.get(s.id);
    const measured = b.total > 0;
    const p = measured ? b.correct / b.total : 0;
    const [lo, hi] = measured ? wilson(b.correct, b.total) : [0, 0];
    /* Marks lost is the honest measure of what a section is costing: its share of the paper times
       the fraction of it that was wrong. A section worth 40 that is 20% short costs more than one
       worth 10 that is 60% short, and the report should say so. */
    const marksLost = measured ? (s.weight * (1 - p)) / 100 : 0;
    const topics = [...b.topics.entries()]
      .map(([id, t]) => ({ id, total: t.total, correct: t.correct, pct: pct(t.correct / t.total) }))
      .sort((a, b2) => b2.total - a.total);
    return {
      id: s.id,
      name: s.name,
      weight: s.weight,
      measured,
      correct: b.correct,
      total: b.total,
      pct: measured ? pct(p) : null,
      lo: measured ? pct(lo) : null,
      hi: measured ? pct(hi) : null,
      marksLost: Math.round(marksLost * 1000) / 1000,
      topics,
    };
  });

  const measured = sections.filter((s) => s.measured);
  const weightSum = measured.reduce((n, s) => n + s.weight, 0);
  const answered = rows.length;
  const unanswered = rows.filter((r) => r.correct === false && r.answered === false).length;

  let composite = null;
  let lo = null;
  let hi = null;
  if (weightSum > 0) {
    const w = measured.reduce((n, s) => n + s.weight * (s.pct / 100), 0);
    composite = pct(w / weightSum);
    /* Variance of a weighted sum of independent proportions, in percentage points. Sections are
       treated as independent samples, which they are: separate pools, separate items. */
    let variance = 0;
    for (const s of measured) {
      const p = s.pct / 100;
      const se2 = (p * (1 - p)) / s.total;
      variance += Math.pow(s.weight / weightSum, 2) * se2;
    }
    const se = Math.sqrt(variance) * 100;
    /* composite and se are already in percentage points here, so this rounds rather than converts.
       Converting twice is how the first version reported a 50-99% interval as 5050-9950 and then
       declared a 12-item sitting "ready" because nothing straddled a boundary any more. */
    const tenth = (x) => Math.round(Math.max(0, Math.min(100, x)) * 10) / 10;
    lo = tenth(composite - Z * se);
    hi = tenth(composite + Z * se);
  }

  /* Placement, in two parts, because a single rule was wrong in both directions.
     Refusing to band any sitting whose interval crosses a cut sounds rigorous and is useless: at 100
     items the interval is about +/-8 points and the cuts are 10 apart, so almost nobody could ever
     be placed. Instead the band comes from the point estimate, always labelled "on this sitting",
     and the interval is printed next to it. What is refused is a sitting too short for the interval
     to mean anything at all, and near a cut the report says so in words rather than pretending the
     boundary was cleared. */
  const straddles = (cut) => lo !== null && lo < cut && hi >= cut;
  let band = 'unplaced';
  let tooShort = true;
  let nearCut = false;
  if (composite !== null && answered >= BANDS.minItems) {
    tooShort = false;
    const weak = measured.filter((s) => s.pct < BANDS.section);
    const clean = composite >= BANDS.ready && weak.length === 0;
    if (clean) band = 'ready';
    else if (composite >= BANDS.borderline) band = 'borderline';
    else band = 'not-yet';
    nearCut = straddles(BANDS.ready) || straddles(BANDS.borderline);
  }

  const LABEL = {
    ready: 'Ready, on this sitting',
    borderline: 'Borderline, on this sitting',
    'not-yet': 'Not yet, on this sitting',
    unplaced: 'This sitting cannot place you',
  };

  const ranked = measured.slice().sort((a, b) => b.marksLost - a.marksLost);
  const reasons = [];
  if (ranked.length) {
    const top = ranked[0];
    reasons.push({
      kind: 'driver',
      text: `${top.name} carries ${top.weight} of the 100 marks on the real paper, and you answered ${top.correct} of ${top.total} there, ${top.pct}%. That one section accounts for ${Math.round(top.marksLost * 100)}% of the marks lost in this sitting.`,
    });
    if (ranked[1] && ranked[1].marksLost > 0) {
      const second = ranked[1];
      reasons.push({
        kind: 'driver',
        text: `${second.name} is the next largest: ${second.correct} of ${second.total}, ${second.pct}%, worth ${second.weight} marks.`,
      });
    }
  }
  for (const s of measured) {
    if (s.pct >= 85) {
      reasons.push({
        kind: 'strength',
        text: `${s.name} is solid at ${s.pct}% over ${s.total} items, and it is worth holding there.`,
      });
    }
  }
  if (other.total > 0) {
    reasons.push({
      kind: 'note',
      text: `${other.total} item${other.total === 1 ? '' : 's'} in this sitting did not belong to a blueprint section and are left out of the composite.`,
    });
  }

  const cautions = [];
  if (track === 'gulf') {
    cautions.push('The SNLE passes at 500 on a 200-800 reporting scale, set by SCFHS\'s standard-setting panel. SCFHS publishes no percentage equivalent, so this report does not give you a predicted scaled score.');
  } else {
    cautions.push('The NCLEX passes at 0.00 logits for the RN and -0.18 for the PN, effective through 31 March 2029. A logit is a position on an ability scale and cannot be computed from a practice sitting, so this report does not predict an NCLEX result.');
  }
  cautions.push('The bands are NurseGulf\'s, not the regulator\'s pass mark. They sit high on purpose: practice items are ones you have been working through, while the real paper is unseen.');
  cautions.push('The bands are not yet calibrated against real outcomes. When people who sat the real exam tell us how they did, they will be, and this line will change.');
  if (tooShort) {
    cautions.push(composite === null
      ? 'This sitting held no blueprint items, so there is nothing to score.'
      : `This sitting was ${answered} items. Below ${BANDS.minItems} the 95% interval is wider than the gap between the bands, so it is not reported as a placement. Sit a longer mock.`);
  } else if (nearCut) {
    cautions.push(`Your 95% interval runs from ${lo}% to ${hi}%, so your true level may sit either side of a band boundary. The band above is the best estimate from this sitting, not a promise about the next one.`);
  }

  return {
    track,
    answered,
    unanswered,
    sections,
    composite,
    lo,
    hi,
    band,
    bandLabel: LABEL[band],
    tooShort,
    nearCut,
    reasons,
    cautions,
    focus: ranked.slice(0, 2).map((s) => ({
      id: s.id,
      name: s.name,
      pct: s.pct,
      weakestTopics: s.topics
        .filter((t) => t.total >= 2 && t.pct < 70)
        .sort((a, b) => a.pct - b.pct)
        .slice(0, 3),
    })),
  };
}
