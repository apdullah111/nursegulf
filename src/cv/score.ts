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

/** A step that cannot be done by editing the CV: a licence or registration to hold first. */
export type BeforeApplying = { id: string; label: string; count: number; total: number; segment: string };

export type Evaluation = {
  destination: string;
  destinationName: string;
  documented: boolean;
  destinationNote: string;
  checks: CheckResult[];
  /** the steps that come before applying, kept out of the fraction because no CV edit moves them */
  before: BeforeApplying[];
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

export function evaluate(parsed: ParsedCV, destCode: string, profile: CvProfile | null, destName?: string): Evaluation {
  // A country the static list does not name is still a country a reader picked, and until 18 December
  // this line fell back to DESTINATIONS[0]: Saudi Arabia. Selecting Italy therefore scored the CV
  // against SCFHS requirements and cited SCFHS rules under an Italy chip - a confident wrong answer
  // about a different country, which is the worst thing this page can produce. A country with no
  // verified inputs gets a destination that carries no requirements and no notes, so the panel says
  // the honest narrower thing and the general CV feedback above stays independent of the pick.
  const dest = DESTINATIONS.find((d) => d.code === destCode)
    ?? { code: destCode, name: destName || destCode, route: '', documented: false, note: '' };
  const checks: CheckResult[] = [];
  const before: BeforeApplying[] = [];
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
        .filter((c) => (country.specialties?.[c]?.total || 0) >= minSample)
        .map((c) => ({
          key: c,
          label: `${clusterLabel(c)} postings in ${dest.name}`,
          total: country.specialties![c].total,
          items: country.specialties![c].items,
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
        const share = count / seg.total;
        if (seg.total < minSample || share < 0.25) continue;
        seen.add(id);
        // A higher qualification satisfies a lower one. A BSN holder is not missing a diploma.
        const met = parsed.items.includes(id)
          || (id === 'edu_diploma' && (parsed.items.includes('edu_bsn') || parsed.items.includes('edu_masters')))
          || (id === 'edu_bsn' && parsed.items.includes('edu_masters'));
        const isBoardLicence = item.cat === 'registration';
        // A licence the candidate has to obtain is not a line on the CV, so it is not scored with
        // the checks that measure the CV. It gets its own line under the fraction instead.
        if (isBoardLicence) {
          before.push({ id: 'freq_' + id, label: item.label, count, total: seg.total, segment: seg.label });
          continue;
        }
        checks.push({
          id: 'freq_' + id,
          label: isBoardLicence ? `${item.label} before applying` : item.label,
          severity: isBoardLicence || share >= 0.5 ? 'gap' : 'minor',
          ok: met,
          missing: met ? [] : [`a line naming ${item.label.toLowerCase()} in the ${item.where} section`],
          where: item.where,
          action: 'add',
          citation: `${count} of ${seg.total} ${seg.label} mention it.`,
          why: 'Employers in this market ask for it. A CV that never names it reads as if the applicant has not done it.',
          count, total: seg.total, segment: seg.label,
        });
      }
    }
  } else if (!dest.documented) {
    /* This used to say we hold no readable posting text for the country, which is a claim about the
       employers. It is only true where their adverts carry nothing (Qatar and Oman: Aster's tenant
       returns empty description, responsibilities and qualifications). For a country whose adverts
       we can read, the honest statement is about our own records, not about their postings. */
    /* This said "we have not built requirement records for X yet, so the postings cannot be ranked
       here", which on 12 December was false for Ireland: cv/req-IE.json held 39 postings that
       morning and the section below ranked them. What is true, and all this function can know, is
       that the country's own registration rules are not scored here - the postings are, by
       rankPostings. A page that says nothing was checked above a ranking teaches the reader to
       believe neither. */
    notes.push(dest.code === 'QA' || dest.code === 'OM'
      ? `We hold no readable posting text for ${dest.name} yet.`
      : `This site has no guide to ${dest.name}'s own registration rules yet, so those rules are not scored here.`);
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
    before,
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

export type ReqPosting = { id: string; key?: string; title: string; spec: string; level: string; years: number | null; items: string[] };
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
  /** postings in the feed with no requirement record at all: our records are behind the feed */
  noRecord: number;
  /** postings with a record that states fewer than two requirements: a real gap in the advert */
  thin: number;
  /** postings in the feed for this country, whether or not a record exists for them */
  feedTotal: number;
  /** roles below the qualification the CV shows, kept out of the list and counted instead */
  belowLevel: number;
  country: string;
  source: string | null;
  builtAt: string | null;
  cvYears: number;
  cvClusters: string[];
};

// ---------------------------------------------------------------- stable key
// A posting id is minted by the feed build and rotates when the feed is rebuilt, so a record
// keyed on the id alone orphans the whole file on a refresh: on 9 December the United Kingdom's
// 759 records matched none of the 159 postings in the feed, and Oman's one record matched none of
// its 8.
//
// The key is country | employer | title | city, normalised. The jobs build emits it on the
// posting row, and that value is used when it is there: one normalisation, theirs. The functions
// below exist so a record from a file built before the feed carried keys can still be joined, and
// they have to agree with the jobs build, so they are deliberately the plain reading of the same
// rule: NFD, combining marks dropped, lowercased, anything that is not a letter or a digit
// becomes one space, each part trimmed, parts joined with a single pipe.
export function normPart(s: string | null | undefined): string {
  if (!s) return '';
  const t = String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  let out = '';
  let space = false;
  for (const ch of t) {
    if (/[\p{L}\p{N}]/u.test(ch)) { out += ch; space = false; }
    else if (out && !space) { out += ' '; space = true; }
  }
  return out.trim();
}

export function postingKey(
  destCode: string,
  job: { employer?: string | null; title?: string | null; city?: string | null },
): string {
  return [destCode.toUpperCase(), normPart(job.employer), normPart(job.title), normPart(job.city)].join('|');
}

/** The key a posting is joined on: the feed's own when the row carries one, ours otherwise. */
export function jobKey(destCode: string, job: Job): string {
  const own = (job as Job & { key?: string }).key;
  return own && own.trim() ? own : postingKey(destCode, job);
}

export function rankPostings(parsed: ParsedCV, jobs: Job[], req: ReqFile | null, destCode: string): Ranking {
  const cvYears = parsed.experience.months / 12;
  const cvItems = new Set(parsed.items);
  const cvClusters = parsed.experience.clusters;
  // Joined on the posting id first, then on the stable key, so a feed rebuild that mints new ids
  // no longer orphans a whole file. A key that two records share is not used at all: two postings
  // with the same employer, title and city are different postings, and joining one to the other's
  // record would rank it on requirements it never stated.
  const byId = new Map<string, ReqPosting>();
  const byKey = new Map<string, ReqPosting>();
  const seenKeys = new Set<string>();
  for (const r of req?.postings || []) {
    byId.set(r.id, r);
    if (!r.key) continue;
    if (seenKeys.has(r.key)) byKey.delete(r.key);
    else { seenKeys.add(r.key); byKey.set(r.key, r); }
  }
  const ranked: Ranked[] = [];
  let noRecord = 0;
  let thin = 0;
  let belowLevel = 0;
  const hasDegree = parsed.items.includes('edu_bsn') || parsed.items.includes('edu_masters');
  const AIDE = /\b(aide|assistant|attendant|helper|orderly|caregiver)\b/i;

  for (const job of jobs) {
    if (/veterinar|animal|pet\b|livestock/i.test(job.title)) continue;
    // A BSN nurse is not helped by being ranked into aide and assistant posts, so those are
    // counted and reported rather than listed as good matches.
    if (hasDegree && AIDE.test(job.title)) { belowLevel += 1; continue; }
    const rec = byId.get(job.id) || byKey.get(jobKey(destCode, job));
    if (!rec) { noRecord += 1; continue; }
    if (rec.items.length < 2) { thin += 1; continue; }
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
    if (!all) { thin += 1; continue; }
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
    ranked, noRecord, thin, feedTotal: jobs.length, belowLevel, country: destCode,
    source: req?.source || null, builtAt: req?.built_at || null,
    cvYears, cvClusters,
  };
}

export const itemLabel = labelOf;
