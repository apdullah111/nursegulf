/**
 * Turn a parsed CV into findings, and a parsed CV plus the feed into a ranked list.
 *
 * Two rules govern everything here.
 * 1. A finding says what to add and where it goes, and it carries the basis it rests on: a
 *    documented requirement with its citation, or a count over postings we could actually read.
 * 2. A posting with no readable requirements is not ranked. It is counted and reported as
 *    unrankable rather than ordered on its title.
 */
import type { ParsedCV } from './parse';
import { BY_ID, CAT_WEIGHT, clusterLabel, labelOf, type ItemCat } from './vocab';
import { DESTINATIONS, SA_NOTES, SA_REQUIREMENTS } from './requirements';
import type { Job } from '../jobs';

export type Severity = 'blocker' | 'gap' | 'minor';

export type Basis =
  | { kind: 'requirement'; citation: string; why: string }
  | { kind: 'frequency'; count: number; total: number; segment: string; why: string }
  | { kind: 'structure'; why: string };

export type Finding = {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  where: string;
  basis: Basis;
  action: 'add' | 'obtain';
};

export type CheckResult = {
  id: string;
  label: string;
  severity: Severity;
  ok: boolean;
  missing: string[];
  where: string;
  citation: string;
  why: string;
  count?: number;
  total?: number;
  segment?: string;
  /** add: a line to write on the CV. obtain: a licence or registration to hold before applying,
      which no edit to the CV can produce. */
  action?: 'add' | 'obtain';
};

export type Evaluation = {
  destination: string;
  destinationName: string;
  documented: boolean;
  destinationNote: string;
  checks: CheckResult[];
  findings: Finding[];
  met: number;
  total: number;
  metWeight: number;
  totalWeight: number;
  percent: number;
  notes: string[];
  cannotKnow: string[];
};

export type ProfileCountry = {
  total: number;
  described: number;
  source?: string;
  items: Record<string, number>;
  years: Record<string, number>;
  specialties: Record<string, { total: number; items: Record<string, number> }>;
};

export type CvProfile = { built_at: string; min_sample: number; countries: Record<string, ProfileCountry> };

const WEIGHT: Record<Severity, number> = { blocker: 3, gap: 2, minor: 1 };

export const CANNOT_KNOW = [
  'Whether the writing is any good. This reads words and dates, not quality.',
  'Whether the nurse is competent. Nothing in a CV proves clinical skill.',
  'Whether a hospital will accept the application. Nobody can know that before applying, and a number that pretended to would be the most damaging thing on this page.',
  'Anything the CV does not say. A missing line counts as missing, never as likely.',
];

export function evaluate(parsed: ParsedCV, destCode: string, profile: CvProfile | null): Evaluation {
  const dest = DESTINATIONS.find((d) => d.code === destCode) || DESTINATIONS[0];
  const checks: CheckResult[] = [];
  const findings: Finding[] = [];
  const notes: string[] = [];

  if (dest.code === 'SA') {
    for (const r of SA_REQUIREMENTS) {
      const ok = r.test(parsed);
      // A "<id>_details" check only adds to its "<id>" sibling when the sibling passed. If the sibling
      // is present and failed, the same evidence already drew its card, so the details card is dropped.
      if (r.id.endsWith('_details')) {
        const base = r.id.slice(0, -'_details'.length);
        const sib = checks.find((c) => c.id === base);
        if (sib && !sib.ok) continue;
      }
      checks.push({
        id: r.id, label: r.label, severity: r.severity, ok, missing: ok ? [] : r.missing(parsed),
        where: r.where, citation: r.citation, why: r.why,
      });
    }
    notes.push(...SA_NOTES);
  }

  // Frequency claims come only from postings whose text was actually read.
  const country = profile?.countries?.[dest.code];
  if (country && country.described > 0) {
    const minSample = profile?.min_sample || 15;
    const segments: { key: string; label: string; total: number; items: Record<string, number> }[] = [
      ...parsed.experience.clusters
        .filter((c) => (country.specialties[c]?.total || 0) >= minSample)
        .map((c) => ({
          key: c,
          label: `${clusterLabel(c)} postings in ${dest.name}`,
          total: country.specialties[c].total,
          items: country.specialties[c].items,
        })),
      { key: 'all', label: `${dest.name} postings with readable text`, total: country.described, items: country.items },
    ];
    const seen = new Set<string>();
    for (const seg of segments) {
      for (const [id, count] of Object.entries(seg.items)) {
        if (seen.has(id)) continue;
        const item = BY_ID[id];
        if (!item) continue;
        if (item.dest && !item.dest.includes(dest.code)) continue;
        if (item.cat === 'clinical') continue;
        if (parsed.items.includes(id)) continue;
        // A higher qualification satisfies a lower one. A BSN holder is not missing a diploma.
        if (id === 'edu_diploma' && (parsed.items.includes('edu_bsn') || parsed.items.includes('edu_masters'))) continue;
        if (id === 'edu_bsn' && parsed.items.includes('edu_masters')) continue;
        const share = count / seg.total;
        if (seg.total < minSample || share < 0.25) continue;
        seen.add(id);
        const isBoardLicence = item.cat === 'registration';
        checks.push({
          id: 'freq_' + id,
          label: isBoardLicence ? `${item.label} before applying` : item.label,
          severity: isBoardLicence || share >= 0.5 ? 'gap' : 'minor',
          ok: false,
          missing: [isBoardLicence
            ? `the registration itself: it is issued by the ${dest.name} board, so it cannot be added by editing the CV`
            : `a line naming ${item.label.toLowerCase()} in the ${item.where} section`],
          where: isBoardLicence ? 'Before applying' : item.where,
          action: isBoardLicence ? 'obtain' : 'add',
          citation: `${count} of ${seg.total} ${seg.label} mention it.`,
          why: 'Employers in this market ask for it. A CV that never names it reads as if the applicant has not done it.',
          count, total: seg.total, segment: seg.label,
        });
      }
    }
  } else if (!dest.documented) {
    notes.push(`We hold no readable posting text for ${dest.name}, so only the general checks could run.`);
  }

  // Certificates: the reader can see which ones were recognised, and which have no date on them.
  const certs = parsed.certificates;
  if (certs.length) {
    const undated = certs.filter((c) => !c.year && !c.expires);
    const expired = certs.filter((c) => c.expired);
    checks.push({
      id: 'cert_dates',
      label: 'A date on every certificate',
      severity: 'minor',
      ok: undated.length === 0 && expired.length === 0,
      missing: [
        ...undated.slice(0, 4).map((c) => `the year ${c.label} was issued`),
        ...expired.slice(0, 4).map((c) => `a current ${c.label}: the one on the CV has expired`),
      ],
      where: 'Certifications',
      citation: 'An undated or expired certificate cannot be counted by an employer or by a verification body.',
      why: 'DataFlow verifies the licence against the issuing authority, and employers ask for current cards. A certificate with no date reads as a claim, not a record.',
    });
  }

  // Structure: true of every CV, everywhere.
  const structure = [
    { id: 'st_readable', label: parsed.wordCount >= 60 ? 'The text could be read' : 'Enough text to judge', ok: parsed.wordCount >= 60,
      severity: 'blocker' as Severity,
      missing: [parsed.wordCount === 0
        ? 'a CV whose text can be selected. A scan or a photo cannot be read, and nothing below this line can be checked.'
        : `a fuller CV: ${parsed.wordCount} words is a summary, not a CV. Add the experience and education sections in full.`],
      where: 'Whole CV',
      why: 'Nothing below this line means anything if there is not enough text to read.' },
    { id: 'st_headings', label: 'Sections a reader can find', ok: parsed.sectionOrder.includes('experience') && parsed.sectionOrder.includes('education'),
      severity: 'gap' as Severity, missing: ['headings for Experience and Education, spelled the usual way'], where: 'Whole CV',
      why: 'A recruiter scans for headings. So does every parsing system an employer uses.' },
    { id: 'st_quantified', label: 'Numbers in the experience section', ok: parsed.quantified >= 0.15, severity: 'minor' as Severity,
      missing: ['a number in the experience bullets: patients, beds, staff, procedures, percentages'], where: 'Experience',
      why: 'Duties read the same on every CV. Numbers are what a reader remembers.' },
  ];
  for (const s of structure) {
    checks.push({
      id: s.id, label: s.label, severity: s.severity, ok: s.ok, missing: s.ok ? [] : s.missing,
      where: s.where, citation: 'General CV structure, not a licensing rule.', why: s.why,
    });
  }

  for (const c of checks) {
    if (c.ok) continue;
    const basis: Basis =
      c.id.startsWith('freq_')
        ? { kind: 'frequency', count: c.count || 0, total: c.total || 0, segment: c.segment || '', why: c.why }
        : c.id.startsWith('st_')
          ? { kind: 'structure', why: c.why }
          : { kind: 'requirement', citation: c.citation, why: c.why };
    findings.push({ id: c.id, severity: c.severity, title: c.label, detail: c.missing.join('; '), where: c.where, basis, action: c.action || 'add' });
  }

  const order: Record<Severity, number> = { blocker: 0, gap: 1, minor: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.title.localeCompare(b.title));

  const metWeight = checks.filter((c) => c.ok).reduce((n, c) => n + WEIGHT[c.severity], 0);
  const totalWeight = checks.reduce((n, c) => n + WEIGHT[c.severity], 0);

  return {
    destination: dest.code,
    destinationName: dest.name,
    documented: dest.documented,
    destinationNote: dest.note,
    checks,
    findings,
    met: checks.filter((c) => c.ok).length,
    total: checks.length,
    metWeight,
    totalWeight,
    percent: totalWeight ? Math.round((metWeight / totalWeight) * 100) : 0,
    notes,
    cannotKnow: CANNOT_KNOW,
  };
}

// ---------------------------------------------------------------- ranking

export type ReqPosting = { id: string; title: string; spec: string; level: string; years: number | null; items: string[] };
export type ReqFile = { built_at: string; country: string; source: string; note: string; postings: ReqPosting[] };

export type Ranked = {
  job: Job;
  met: number;
  total: number;
  coverage: number;
  missing: string[];
  yearsRequired: number | null;
  yearsOk: boolean | null;
  specMatch: boolean;
};

export type Ranking = {
  ranked: Ranked[];
  unrankable: number;
  /** roles below the qualification the CV shows, kept out of the list and counted instead */
  belowLevel: number;
  country: string;
  source: string | null;
  builtAt: string | null;
  cvYears: number;
  cvClusters: string[];
};

export function rankPostings(parsed: ParsedCV, jobs: Job[], req: ReqFile | null, destCode: string): Ranking {
  const cvYears = parsed.experience.months / 12;
  const cvItems = new Set(parsed.items);
  const cvClusters = parsed.experience.clusters;
  const records = new Map((req?.postings || []).map((r) => [r.id, r]));
  const ranked: Ranked[] = [];
  let unrankable = 0;
  let belowLevel = 0;
  const hasDegree = parsed.items.includes('edu_bsn') || parsed.items.includes('edu_masters');
  const AIDE = /\b(aide|assistant|attendant|helper|orderly|caregiver)\b/i;

  for (const job of jobs) {
    if (/veterinar|animal|pet\b|livestock/i.test(job.title)) continue;
    // A BSN nurse is not helped by being ranked into aide and assistant posts, so those are
    // counted and reported rather than listed as good matches.
    if (hasDegree && AIDE.test(job.title)) { belowLevel += 1; continue; }
    const rec = records.get(job.id);
    if (!rec || rec.items.length < 2) { unrankable += 1; continue; }
    let got = 0;
    let all = 0;
    const missing: string[] = [];
    for (const id of rec.items) {
      const item = BY_ID[id];
      if (!item) continue;
      const w = CAT_WEIGHT[item.cat as ItemCat] ?? 1;
      all += w;
      if (cvItems.has(id)) got += w;
      else missing.push(item.label);
    }
    if (!all) { unrankable += 1; continue; }
    const yearsOk = rec.years === null ? null : cvYears + 0.01 >= rec.years;
    const specMatch = rec.spec !== 'general' && cvClusters.includes(rec.spec);
    // A posting that states two requirements must not beat one that states twelve just because
    // both were met. Two units of weight are added to both sides, which pulls small postings
    // towards the middle instead of letting them sit at 100%.
    const PRIOR = 2;
    ranked.push({
      job,
      met: rec.items.filter((id) => cvItems.has(id)).length,
      total: rec.items.length,
      coverage: (got + PRIOR * 0.5) / (all + PRIOR),
      missing,
      yearsRequired: rec.years,
      yearsOk,
      specMatch,
    });
  }

  ranked.sort((a, b) => {
    const gate = (r: Ranked) => (r.yearsOk === false ? 2 : r.yearsOk === null ? 1 : 0);
    const fit = (r: Ranked) => r.coverage + (r.specMatch ? 0.12 : 0);
    return gate(a) - gate(b)
      || fit(b) - fit(a)
      || b.met - a.met;
  });

  return {
    ranked, unrankable, belowLevel, country: destCode,
    source: req?.source || null, builtAt: req?.built_at || null,
    cvYears, cvClusters,
  };
}

export const itemLabel = labelOf;
