/**
 * Analytics: pure arithmetic over a progress snapshot and the bank. No React, no DOM, no storage.
 *
 * The readiness number is the only opinionated thing here, so it is spelled out in one place:
 *
 *   readiness = sum over areas of  weight(area) x accuracy(area) x coverage(area)
 *
 * weight comes from the published exam blueprint (SCFHS 40/30/20/10 for the SNLE, the 2026
 * NCLEX-RN test plan for that track). coverage is how much of one exam's worth of items in that
 * area has been answered, capped at 1, so ten lucky questions cannot buy a whole area. An area
 * with no answers contributes nothing and is reported as unmeasured rather than assumed at zero.
 *
 * It is an estimate of preparation, not a predicted score, and the screen says so.
 */
import type { Item } from './bank';
import { SPECS, sectionMeta, trackSections, type TrackId } from './taxonomy';
import type { ProgressSnapshot } from './progress';

export type AreaStat = {
  id: string;
  name: string;
  short: string;
  weight: number;
  seen: number;
  correct: number;
  accuracy: number | null;
  /** items of one exam's worth in this area, the denominator for coverage */
  target: number;
  coverage: number;
  /** accuracy x coverage, 0..1, the piece this area contributes to readiness */
  mastery: number;
};

export type TopicStat = {
  topic: string;
  name: string;
  section: string;
  sectionName: string;
  seen: number;
  wrong: number;
  errorRate: number;
  wrongIds: string[];
};

export type DayStat = { key: string; label: string; n: number; isToday: boolean };

export type MockPoint = { at: number; pct: number; label: string };

export type Band = { index: number; name: string; note: string };

export const BANDS: { at: number; name: string; note: string }[] = [
  { at: 0, name: 'Starting out', note: 'Enough answers to begin measuring.' },
  { at: 40, name: 'Building', note: 'The foundations are forming. Keep the weak areas in rotation.' },
  { at: 60, name: 'Approaching exam-ready', note: 'Close. The thin areas are where the marks are.' },
  { at: 75, name: 'Exam-ready on this bank', note: 'Strong across the blueprint. A full mock under time is the real test.' },
];

export type Analytics = {
  track: TrackId;
  examName: string;
  hasData: boolean;
  answered: number;
  correct: number;
  accuracy: number | null;
  /** the share of the whole track's bank that has been answered */
  bankCoverage: number;
  bankTotal: number;
  readiness: number | null;
  band: Band | null;
  bandProgress: number;
  nextBand: { at: number; name: string } | null;
  areasMeasured: number;
  areas: AreaStat[];
  weak: TopicStat[];
  days: DayStat[];
  activeDays: number;
  streak: number;
  bestDay: number;
  perActiveDay: number;
  last14: number;
  mocks: { count: number; best: number | null; last: number | null; series: MockPoint[] };
  mistakeCount: number;
};

const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const pretty = (id: string) =>
  (id || 'unfiled')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bAnd\b/g, 'and');

export function bandFor(readiness: number): { band: Band; next: { at: number; name: string } | null; progress: number } {
  let i = 0;
  for (let k = 0; k < BANDS.length; k++) if (readiness >= BANDS[k].at) i = k;
  const cur = BANDS[i];
  const next = BANDS[i + 1] || null;
  const span = next ? next.at - cur.at : 25;
  const progress = Math.max(0, Math.min(1, (readiness - cur.at) / span));
  return { band: { index: i + 1, name: cur.name, note: cur.note }, next: next ? { at: next.at, name: next.name } : null, progress };
}

export function computeAnalytics(snap: ProgressSnapshot, items: Item[], track: TrackId): Analytics {
  const spec = SPECS[track];
  const sections = trackSections(track);
  const byId = new Map<string, Item>();
  for (const it of items) if (it.track === track) byId.set(it.id, it);

  // ---- answers, joined to the bank so each one knows its area and topic
  const seenByArea = new Map<string, number>();
  const okByArea = new Map<string, number>();
  const topics = new Map<string, { seen: number; wrong: number; ids: string[]; section: string }>();
  const perDay = new Map<string, number>();
  let answered = 0;
  let correct = 0;

  for (const a of snap.answers) {
    const it = byId.get(a.itemId);
    if (!it) continue;
    const areaId = sectionMeta(track, it.section).id;
    answered++;
    if (a.ok) correct++;
    seenByArea.set(areaId, (seenByArea.get(areaId) || 0) + 1);
    if (a.ok) okByArea.set(areaId, (okByArea.get(areaId) || 0) + 1);
    const tk = it.topic || 'unfiled';
    const t = topics.get(tk) || { seen: 0, wrong: 0, ids: [], section: areaId };
    t.seen++;
    if (!a.ok) { t.wrong++; t.ids.push(it.id); }
    topics.set(tk, t);
    if (a.at) {
      const k = dayKey(a.at);
      perDay.set(k, (perDay.get(k) || 0) + 1);
    }
  }

  // ---- areas and the blueprint-weighted readiness
  const examItems = Math.max(1, spec.minItems);
  const areas: AreaStat[] = sections.map((s) => {
    const seen = seenByArea.get(s.id) || 0;
    const ok = okByArea.get(s.id) || 0;
    const accuracy = seen ? ok / seen : null;
    const target = Math.max(10, Math.round((s.weight / 100) * examItems));
    const coverage = Math.min(1, seen / target);
    return {
      id: s.id, name: s.name, short: s.short, weight: s.weight,
      seen, correct: ok, accuracy, target, coverage,
      mastery: (accuracy ?? 0) * coverage,
    };
  });
  const areasMeasured = areas.filter((a) => a.seen > 0).length;
  const readiness = areasMeasured
    ? Math.round(Math.min(100, areas.reduce((n, a) => n + (a.weight / 100) * (a.mastery || 0), 0) * 100))
    : null;
  const bandInfo = readiness === null ? null : bandFor(readiness);

  // ---- weakest topics, only where there is enough evidence to say anything
  const weak: TopicStat[] = [...topics.entries()]
    .filter(([, t]) => t.seen >= 5 && t.wrong > 0)
    .map(([topic, t]) => ({
      topic,
      name: pretty(topic),
      section: t.section,
      sectionName: sectionMeta(track, t.section).short,
      seen: t.seen,
      wrong: t.wrong,
      errorRate: t.wrong / t.seen,
      wrongIds: t.ids,
    }))
    .sort((a, b) => b.errorRate - a.errorRate || b.wrong - a.wrong)
    .slice(0, 5);

  // ---- momentum, last 14 days ending today
  const days: DayStat[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = dayKey(d.getTime());
    days.push({
      key,
      label: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()],
      n: perDay.get(key) || 0,
      isToday: i === 0,
    });
  }
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].n > 0) streak++;
    else if (i === days.length - 1) continue; // today may not have started yet
    else break;
  }
  const activeDays = days.filter((d) => d.n > 0).length;
  const last14 = days.reduce((n, d) => n + d.n, 0);
  const bestDay = days.reduce((n, d) => Math.max(n, d.n), 0);

  // ---- mocks on this track
  const mocks = (snap.mocks || [])
    .filter((m) => m.track === track && m.total > 0)
    .slice()
    .sort((a, b) => a.at - b.at);
  const series: MockPoint[] = mocks.map((m) => ({ at: m.at, pct: Math.round((m.score / m.total) * 100), label: m.label }));
  const pcts = series.map((p) => p.pct);

  const mistakeCount = Object.entries(snap.mistakes || {}).filter(([id, m]) => {
    const it = byId.get(id);
    return it && (m.days || []).length < 2;
  }).length;

  const bankTotal = byId.size;

  return {
    track,
    examName: spec.name,
    hasData: answered > 0 || mocks.length > 0,
    answered,
    correct,
    accuracy: answered ? correct / answered : null,
    bankCoverage: bankTotal ? answered / bankTotal : 0,
    bankTotal,
    readiness,
    band: bandInfo ? bandInfo.band : null,
    bandProgress: bandInfo ? bandInfo.progress : 0,
    nextBand: bandInfo ? bandInfo.next : { at: 40, name: BANDS[1].name },
    areasMeasured,
    areas,
    weak,
    days,
    activeDays,
    streak,
    bestDay,
    perActiveDay: activeDays ? Math.round(last14 / activeDays) : 0,
    last14,
    mocks: {
      count: series.length,
      best: pcts.length ? Math.max(...pcts) : null,
      last: pcts.length ? pcts[pcts.length - 1] : null,
      series,
    },
    mistakeCount,
  };
}
