import React, { useEffect, useMemo, useState } from 'react';
import './ready.css';
import { buildReadyReport } from '../scripts/gulf-ready.mjs';
import { isCorrect } from './bank';
import type { Bank, Item } from './bank';
import type { ExamResult } from './Exam';
import type { TrackId } from './taxonomy';
import { Bar, Counter, useReveal } from './motion';
import { useAccessState, can } from './access';

/* The Gulf Ready report: what one sitting says, why, and what to do next.

   It is free to any account, so it is written for somebody who will act on it, and it is
   built the way the rest of the site is built: ui.css for the page head, the sections and the card,
   tokens.css for every colour, size and duration, and the site's own motion. There is no colour
   literal, no font size and no millisecond value in ready.css that is not a token.

   Nothing here predicts. docs/gulf-ready-pass-standard.md sets out why: SCFHS publishes a scaled
   score with no percentage equivalent and NCSBN publishes a logit standard that cannot be computed
   from a practice sitting, so a predicted score or a pass probability would be invented. The report
   shows what was measured, how sure it is, and what it does not claim.

   It prints, because a report people keep is a report they print. */

const BASE = (import.meta as any).env?.BASE_URL || '/';

/* Documents are filed by pathway and step, so the report can hand somebody the set in the order the
   authority asks for it rather than a pile sorted by title. */
const PATHWAY_FOR: Record<string, string> = { gulf: 'snle', nclex: 'us' };

type CatalogDoc = {
  id: string;
  pathway?: string;
  step?: number | null;
  step_title?: string | null;
  title: string;
  authority?: string | null;
  country?: string | null;
  filename?: string | null;
};

const TONE: Record<string, string> = { ready: 'ready', borderline: 'borderline', 'not-yet': 'low', unplaced: 'none' };

export function Ready({ bank, result, go, standalone = false }: { bank: Bank | null; result: ExamResult | null; go: (name: string, arg?: string) => void; standalone?: boolean }) {
  // App already owns the main landmark. Only the standalone prerender needs one here.
  const Shell = standalone ? 'main' : 'div';
  const access = useAccessState();
  const reportOpen = can('gulf-ready-report', access);
  const trial = access === 'entitled' && trialPlan();
  const who = trial ? trialWho() : '';
  const onPrint = useLimitedPrint(trial);
  const opensBlocked = useOpenGuard();
  const [docs, setDocs] = useState<CatalogDoc[] | null>(null);
  const [docsFailed, setDocsFailed] = useState(false);
  useReveal('ready');

  useEffect(() => {
    let live = true;
    fetch(BASE + 'documents/catalog.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (live) setDocs(Array.isArray(d?.documents) ? d.documents : []); })
      .catch(() => { if (live) { setDocs([]); setDocsFailed(true); } });
    return () => { live = false; };
  }, []);

  const byId = useMemo(() => {
    const m = new Map<string, Item>();
    for (const it of ((bank?.items || []) as Item[])) m.set(it.id, it);
    return m;
  }, [bank]);

  const report = useMemo(() => {
    if (!result) return null;
    const rows = result.itemIds.map((id) => {
      const item = byId.get(id);
      if (!item) return null;
      const answer = result.answers[id];
      return {
        section: item.section,
        topic: item.topic,
        correct: isCorrect(item, answer ?? null),
        answered: answer !== null && answer !== undefined,
      };
    }).filter(Boolean) as { section: string; topic: string; correct: boolean; answered: boolean }[];
    return buildReadyReport({ track: result.track as TrackId, rows });
  }, [result, byId]);

  if (!result) {
    return (
      <Shell className="wrap ready-wrap">
        <header className="ui-head">
          <span className="ui-kicker">Gulf Ready</span>
          <h1 className="ui-title">The report one sitting earns you</h1>
          <p className="ui-lede">Your score in each part of the published blueprint, what it costs you, what to work on next, and what the report does not claim.</p>
        </header>
        <section className="ui-sec">
          <div className="ui-card ui-card--accent rp-empty">
            <p>It needs a sitting to read. Sit a mock exam and the report opens by itself when you finish.</p>
            <button className="rp-btn" type="button" onClick={() => go('mock')}>Sit a mock exam</button>
          </div>
        </section>
      </Shell>
    );
  }

  if (!report) return null;

  /* The report is free, and an account is the only thing it asks for. A signed-out visitor sees
     that it exists and what it holds; the numbers open the moment they sign in. */
  if (!reportOpen) return <ReportPreview result={result} />;
  if (opensBlocked) {
    return (
      <Shell className="wrap ready-wrap">
        <header className="ui-head">
          <span className="ui-kicker">Gulf Ready</span>
          <h1 className="ui-title">This report has been opened a lot</h1>
          <p className="ui-lede">
            Twenty opens in an hour is more than reading. Nothing is lost: your sitting is saved, and the
            report is here again in a little while. If this was not you, change your password and write to
            nursegulf.eg@gmail.com.
          </p>
        </header>
      </Shell>
    );
  }

  const pathway = PATHWAY_FOR[result.track] || 'egypt';
  const set = (docs || []).filter((d) => d.pathway === pathway).sort((a, b) => (a.step ?? 999) - (b.step ?? 999));
  const tone = TONE[report.band] || 'none';

  return (
    <Shell className="wrap ready-wrap">
      <header className="ui-head">
        <span className="ui-kicker">Gulf Ready report</span>
        <h1 className="ui-title">{report.bandLabel}</h1>
        <p className="ui-lede">
          {report.composite === null
            ? 'This sitting held no blueprint items to score.'
            : `Weighted across the blueprint you answered ${report.composite}% of this paper correctly${report.lo !== null ? `, and the honest range for your true level is ${report.lo}% to ${report.hi}%` : ''}.`}
        </p>
        <p className="ui-stamp">
          <span>{report.answered} item{report.answered === 1 ? '' : 's'}</span>
          <span aria-hidden="true">·</span>
          <span>{result.title}</span>
          <span aria-hidden="true">·</span>
          <span>{new Date(result.finishedAt).toLocaleDateString()}</span>
        </p>
      </header>

      <section className="ui-sec">
        <div className="ui-card ui-card--accent rp-verdict" data-band={tone}>
          <div className="rp-score">
            <b>{report.composite === null ? '–' : <Counter value={report.composite} suffix="%" />}</b>
            <span>Weighted score</span>
          </div>
          {report.lo !== null && (
            <div className="rp-range">
              <span>95% range</span>
              <strong>{report.lo}% – {report.hi}%</strong>
            </div>
          )}
          <span className="rp-bandtag">{report.band === 'unplaced' ? 'Not placed' : report.band === 'ready' ? 'Ready' : report.band === 'borderline' ? 'Borderline' : 'Not yet'}</span>
        </div>
      </section>

      <section className="ui-sec">
        <div className="ui-sec-head"><h2 className="ui-sec-title">Where the marks went</h2></div>
        <div className="ui-card">
          <table className="rp-table">
            <thead>
              <tr><th>Part of the paper</th><th>Worth</th><th>You</th><th>Range</th></tr>
            </thead>
            <tbody>
              {report.sections.map((s: any) => (
                <tr key={s.id} data-measured={s.measured ? 'yes' : 'no'}>
                  <td>{s.name}</td>
                  <td className="rp-num" data-label="Worth">{s.weight}</td>
                  <td className="rp-num" data-label="You">{s.measured ? `${s.pct}%` : 'not in this sitting'}</td>
                  <td className="rp-num" data-label="Range">{s.measured ? `${s.lo}–${s.hi}%` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ui-sec-note">"Worth" is the share of the real paper that part carries, from the published blueprint. "Range" is the 95% interval for that part on this sitting.</p>
        </div>
      </section>

      <section className="ui-sec">
        <div className="ui-sec-head"><h2 className="ui-sec-title">Why this reading</h2></div>
        <div className="ui-card">
          <ul className="rp-list">
            {report.reasons.map((r: any, i: number) => <li key={i} data-kind={r.kind}>{r.text}</li>)}
          </ul>
        </div>
      </section>

      {report.focus.length > 0 && (
        <section className="ui-sec">
          <div className="ui-sec-head"><h2 className="ui-sec-title">What to work on next</h2></div>
          <div className="ui-card">
            <ol className="rp-focus">
              {report.focus.map((f: any) => (
                <li key={f.id}>
                  <div className="rp-focus-top">
                    <b>{f.name}</b>
                    <span>{f.pct}%</span>
                  </div>
                  <Bar pct={f.pct ?? 0} tone={f.pct !== null && f.pct < 65 ? 'amber' : 'teal'} />
                  {f.weakestTopics.length > 0 && (
                    <p>Weakest inside it: {f.weakestTopics.map((t: any) => `${String(t.id).replace(/_/g, ' ')} (${t.pct}% of ${t.total})`).join(', ')}.</p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      <section className="ui-sec">
        <div className="ui-sec-head"><h2 className="ui-sec-title">The papers this route asks for</h2></div>
        <div className="ui-card">
          {docs === null && <p className="ui-sec-note">Loading the document set…</p>}
          {docsFailed && <p className="ui-sec-note">The document set did not load. It is on the documents page.</p>}
          {docs !== null && set.length === 0 && !docsFailed && <p className="ui-sec-note">No documents are filed against this route yet.</p>}
          {set.length > 0 && (
            <ol className="rp-docs">
              {set.map((d) => (
                <li key={d.id}>
                  <span className="rp-step">{d.step ? `Step ${d.step}` : 'Step'}</span>
                  <span className="rp-doc-t">{d.title}</span>
                  <span className="rp-doc-w">{d.authority || d.country || ''}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="ui-sec">
        <div className="ui-sec-head"><h2 className="ui-sec-title">What this report does not say</h2></div>
        <div className="rp-caveats">
          <ul>{report.cautions.map((c: string, i: number) => <li key={i}>{c}</li>)}</ul>
        </div>
      </section>

      <footer className="rp-foot">
        <button className="rp-btn" type="button" onClick={onPrint}>Print or save as PDF</button>
      </footer>
    </Shell>
  );
}

/* What a signed-out visitor sees of the report. Nothing is sold any more, so this is not a teaser
   for a purchase: it names what the report holds and asks for the one thing that opens it, an
   account. A signed-in person never sees this card. */
function ReportPreview({ result }: { result: ExamResult }) {
  const sits = result && result.itemIds ? result.itemIds.length : 0;
  return (
    <div className="wrap ready-wrap">
      <header className="ui-head">
        <span className="ui-kicker">Gulf Ready</span>
        <h1 className="ui-title">Your sitting is saved</h1>
        <p className="ui-lede">
          {sits} question{sits === 1 ? '' : 's'} recorded. The report turns that into a score in each part of the
          published blueprint, what it costs you, and what to work on next. It is free, and an account is the only
          thing it asks for.
        </p>
      </header>
      <section className="ui-sec">
        <div className="ui-card rp-empty">
          <p>The report holds five parts:</p>
          <ul>
            <li>your score in each of the four blueprint areas, with how sure the number is</li>
            <li>the areas that cost you the most marks, in order</li>
            <li>what to work on next, from the same bank you sat</li>
            <li>the documents your pathway needs, filed in the order the authority asks for them</li>
            <li>what the report does not claim, in plain words</li>
          </ul>
          <p className="rp-note">
            Create an account or sign in and the report opens on this sitting. There is nothing to pay, on this page
            or anywhere else on the site.
          </p>
          <div className="rp-actions">
            <button className="rp-btn" type="button" data-auth-open="" onClick={openAccount}>Create an account or sign in</button>
            <a className="rp-btn" href={BASE}>See the rest of the site</a>
          </div>
        </div>
      </section>
    </div>
  );
}

/* The dialog the account layer already owns; this card only asks it to open. */
function openAccount() {
  const a = typeof window === 'undefined' ? null : (window as any).NurseGulfAuth;
  if (a && a.open) a.open('signup');
}

/* ---------------------------------------------------------------- the trial copy

   The trial is the whole product for seven days, which makes it the one place a person could take a
   copy and hand it round. So the trial copy carries the account and the date across the page, faint
   enough to read the report through and plain enough that a screenshot identifies whose it is. A
   paid account gets no watermark at all: they bought it, and marking their copy would be rude.

   This is deterrence, not prevention. Nothing here blocks a screenshot and nothing claims to. */
function trialPlan(): boolean {
  const a = typeof window === 'undefined' ? null : (window as any).NurseGulfAuth;
  const v = a && a.getAccess ? a.getAccess() || {} : {};
  return v.state === 'entitled' && v.plan === 'trial';
}

function trialWho(): string {
  const a = typeof window === 'undefined' ? null : (window as any).NurseGulfAuth;
  const s = a && a.getSession ? a.getSession() : null;
  return (s && s.user && s.user.email) || 'this account';
}

function ReportWatermark({ who }: { who: string }) {
  const day = new Date().toISOString().slice(0, 10);
  const line = who + '  ·  ' + day + '  ·  trial copy';
  return (
    <div className="rp-mark" aria-hidden="true">
      {Array.from({ length: 14 }).map((_, i) => <span key={i}>{line}</span>)}
    </div>
  );
}

/* ---------------------------------------------------------------- rate limits

   A limit on opening and printing the report, in every state: a person refreshing or printing in a
   loop is either a bug or somebody collecting the product a page at a time. It is generous enough
   that no honest reader meets it, and it says plainly what happened instead of failing silently. */
const LIMIT_WINDOW_MS = 60 * 60 * 1000;
const OPEN_LIMIT = 20;
const PRINT_LIMIT = 6;

function readTally(key: string): number[] {
  try {
    const raw = window.localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    const cut = Date.now() - LIMIT_WINDOW_MS;
    return Array.isArray(arr) ? arr.filter((t: number) => typeof t === 'number' && t > cut) : [];
  } catch {
    return [];
  }
}

function writeTally(key: string, times: number[]) {
  try { window.localStorage.setItem(key, JSON.stringify(times)); } catch { /* a browser that refuses storage just has no limit */ }
}

/* The open limit, in every state. Counted per device, because a report is a page and the person is
   the one looking at it; a limit that lives on the server would need a session for every open. */
function useOpenGuard(): boolean {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const times = readTally('ng:report:open');
    if (times.length >= OPEN_LIMIT) { setBlocked(true); return; }
    writeTally('ng:report:open', [...times, Date.now()]);
  }, []);
  return blocked;
}

function useLimitedPrint(trial: boolean) {
  return () => {
    const times = readTally('ng:report:print');
    if (times.length >= PRINT_LIMIT) {
      window.alert('This report has been printed ' + PRINT_LIMIT + ' times in the last hour. If that was not you, change your password and write to nursegulf.eg@gmail.com.');
      return;
    }
    writeTally('ng:report:print', [...times, Date.now()]);
    /* The collection alert: printing a trial copy is recorded on this device and said out loud,
       because the copy that leaves the screen is the one that matters. */
    /* The alert that reaches him: the print is written to the database against this account, so it
       is not just a local event the printer alone can see. Fire and forget - a failed write must
       never stop somebody printing the report they paid for. */
    const auth = typeof window === 'undefined' ? null : (window as any).NurseGulfAuth;
    if (auth && auth.client && typeof auth.client.rpc === 'function') {
      Promise.resolve(auth.client.rpc('ng_report_event', { p_kind: 'print' })).catch(() => {});
    }
    try {
      window.dispatchEvent(new CustomEvent('nursegulf:report-printed', { detail: { at: Date.now(), prints: readTally('ng:report:print').length, trial } }));
    } catch { /* nothing to do */ }
    window.print();
  };
}
