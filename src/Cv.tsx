import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle, IconArrowRight, IconCircleCheck, IconExternalLink, IconFileText, IconInfoCircle, IconSparkles, IconUpload,
} from '@tabler/icons-react';
import { Bar, Counter, Tilt, reducedMotion } from './motion';
import { parseCV, type ParsedCV } from './cv/parse';
import { evaluate, rankPostings, type CvProfile, type Evaluation, type Ranking, type ReqFile } from './cv/score';
import { DESTINATIONS } from './cv/requirements';
import { extractFile } from './cv/extract';
import { loadJobs, type Job } from './jobs';
import './cv.css';

const BASE = (import.meta as any).env?.BASE_URL || '/';

/** destination codes the feed can rank at all, because a requirement file is built for them */
// Every destination is asked for a requirement file; the ones with no readable postings say so
// themselves. A hardcoded short list is how the UAE kept showing "no file built" after its file existed.
const RANKABLE = new Set(['SA', 'AE', 'QA', 'GB', 'SG']);

const SEVERITY_LABEL: Record<string, string> = { blocker: 'Blocks the file', gap: 'Missing', minor: 'Worth fixing' };
const severityLabel = (f: { severity: string; action: string }) =>
  f.action === 'obtain' ? 'Before applying' : SEVERITY_LABEL[f.severity];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12" -> "Dec 2026", because a person reads a date, not an ISO string */
const monthLabel = (iso: string) => {
  const [y, m] = iso.split('-');
  const i = Number(m) - 1;
  return `${MONTH_NAMES[i] || m} ${y}`;
};

function Ring({ pct }: { pct: number }) {
  const [p, setP] = useState(() => (reducedMotion() ? pct : 0));
  useEffect(() => {
    if (reducedMotion()) { setP(pct); return; }
    const id = requestAnimationFrame(() => setP(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <svg className="cv-ring" viewBox="0 0 80 80" aria-hidden>
      <circle cx="40" cy="40" r={r} className="cv-ring-track" />
      <circle
        cx="40" cy="40" r={r} className="cv-ring-fill"
        strokeDasharray={c}
        strokeDashoffset={c - (c * p) / 100}
      />
    </svg>
  );
}

function FindingRow({ f, i }: { f: Evaluation['findings'][number]; i: number }) {
  const basis = f.basis;
  return (
    <li className={'cv-find cv-find-' + f.severity} style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
      <div className="cv-find-head">
        <span className="cv-sev">{severityLabel(f)}</span>
        <h3>{f.title}</h3>
      </div>
      <p className="cv-find-add">
        <strong>{f.action === 'obtain' ? 'Needed before you apply:' : 'Add:'}</strong> {f.detail}
      </p>
      <p className="cv-find-where">
        {f.action === 'obtain' ? <>This is <b>{f.where.toLowerCase()}</b>, not a CV edit.</> : <>Put it in <b>{f.where}</b>.</>}
      </p>
      <p className="cv-find-basis">
        {basis.kind === 'frequency'
          ? <>{basis.count} of {basis.total} {basis.segment} mention it.</>
          : basis.kind === 'requirement'
            ? <>{basis.citation}</>
            : <>{basis.why}</>}
      </p>
      {basis.kind !== 'structure' && <p className="cv-find-why">{basis.why}</p>}
    </li>
  );
}

export function Cv() {
  const [dest, setDest] = useState('SA');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState<ParsedCV | null>(null);
  const [profile, setProfile] = useState<CvProfile | null>(null);
  const [req, setReq] = useState<ReqFile | null>(null);
  const [reqState, setReqState] = useState<'idle' | 'loading' | 'missing' | 'ok'>('idle');
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [feedState, setFeedState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const outRef = useRef<HTMLDivElement | null>(null);

  // The profile is what turns a missing line into a counted claim. No profile, no frequency lines.
  useEffect(() => {
    let live = true;
    fetch(BASE + 'cv/profile.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d && d.countries) setProfile(d); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  const destInfo = DESTINATIONS.find((d) => d.code === dest) || DESTINATIONS[0];

  useEffect(() => {
    if (!parsed || !RANKABLE.has(dest)) { setReq(null); setReqState('idle'); return; }
    let live = true;
    setReqState('loading');
    fetch(`${BASE}cv/req-${dest}.json`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        if (d && Array.isArray(d.postings)) { setReq(d); setReqState('ok'); }
        else { setReq(null); setReqState('missing'); }
      })
      .catch(() => { if (live) { setReq(null); setReqState('missing'); } });
    return () => { live = false; };
  }, [dest, !!parsed]);

  useEffect(() => {
    if (!parsed) return;
    let live = true;
    setFeedState('loading');
    loadJobs()
      .then((s) => {
        if (!live) return;
        if (s.kind === 'ok') {
          const c = s.feed.countries.find((x) => x.code === dest);
          setJobs(c ? c.jobs : []);
          setFeedState('ok');
        } else { setJobs([]); setFeedState('error'); }
      })
      .catch(() => { if (live) { setJobs([]); setFeedState('error'); } });
    return () => { live = false; };
  }, [dest, !!parsed]);

  const evaluation = useMemo(() => (parsed ? evaluate(parsed, dest, profile) : null), [parsed, dest, profile]);
  const ranking: Ranking | null = useMemo(
    () => (parsed && jobs && RANKABLE.has(dest) ? rankPostings(parsed, jobs, req, dest) : null),
    [parsed, jobs, req, dest],
  );

  const run = useCallback((raw: string) => {
    const p = parseCV(raw);
    setParsed(p);
    requestAnimationFrame(() => outRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }));
  }, []);

  const onFile = useCallback(async (file: File) => {
    setBusy(true);
    setProblem('');
    setFileName(file.name);
    const res = await extractFile(file);
    setBusy(false);
    if (res.problem) { setProblem(res.problem); if (!res.text) return; }
    setText(res.text);
    if (res.text.trim()) run(res.text);
  }, [run]);

  // Cap each employer at two entries so the top of the list is a spread of employers, not one
  // agency that posted the same advert eight times.
  const top = useMemo(() => {
    const out: NonNullable<typeof ranking>['ranked'] = [];
    const per = new Map<string, number>();
    for (const r of ranking?.ranked || []) {
      const k = r.job.employer || '';
      const n = per.get(k) || 0;
      if (n >= 2) continue;
      per.set(k, n + 1);
      out.push(r);
      if (out.length === 8) break;
    }
    return out;
  }, [ranking]);
  const cleared = evaluation?.findings.length === 0;

  return (
    <section className="cv">
      <header className="cv-head">
        <span className="eyebrow"><span className="dot" />CV check</span>
        <h1>What your CV already proves</h1>
        <p className="sub">
          Your CV is read against the requirements the postings in this feed actually state, and,
          for Saudi Arabia, against the SCFHS classification file this site documents. Every line
          below names what it came from. Nothing here guesses.
        </p>
      </header>

      <div className="cv-dest" role="group" aria-label="Where you are applying">
        <span className="cv-dest-label">Applying to</span>
        {DESTINATIONS.map((d) => (
          <button key={d.code} className={'cv-chip' + (d.code === dest ? ' on' : '')} onClick={() => setDest(d.code)}>
            {d.name}
          </button>
        ))}
      </div>

      <div className="card pad cv-input">
        <div className="cv-input-head">
          <h2><IconFileText size={18} stroke={1.8} /> Your CV</h2>
          <span className="cv-hint">A PDF, a Word file or the text pasted in. Nothing leaves this browser.</span>
        </div>
        <textarea
          className="cv-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste your CV here, or open a file below."
          rows={7}
          aria-label="CV text"
        />
        <div className="cv-input-foot">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,text/plain"
            hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }}
          />
          <button className="btn s" onClick={() => fileRef.current?.click()} disabled={busy}>
            <IconUpload size={16} stroke={2} />{busy ? 'Reading…' : 'Open a file'}
          </button>
          {fileName && <span className="cv-file">{fileName}</span>}
          <button className="btn p cv-run" onClick={() => run(text)} disabled={!text.trim() || busy}>
            <IconSparkles size={16} stroke={2} />Read it<IconArrowRight size={16} stroke={2} />
          </button>
        </div>
        {problem && <p className="cv-problem"><IconAlertTriangle size={15} stroke={2} />{problem}</p>}
        {parsed?.problems.map((p) => <p className="cv-problem" key={p}><IconInfoCircle size={15} stroke={2} />{p}</p>)}
      </div>

      <div ref={outRef} className="cv-out" />

      {evaluation && (
        <>
          <div className="card pad cv-verdict">
            <div className="cv-verdict-top">
              <div className="cv-verdict-num">
                <Ring pct={evaluation.percent} />
                <div className="cv-verdict-mid">
                  <strong className={`${evaluation.met}/${evaluation.total}`.length > 4 ? 'long' : ''}><Counter value={evaluation.met} /><span>/{evaluation.total}</span></strong>
                  <em>checks</em>
                </div>
              </div>
              <div className="cv-verdict-copy">
                {/* The ring and this line are the same statement, in the same numbers, so they
                    cannot read as a contradiction at a glance. */}
                <h2>
                  {cleared
                    ? `All ${evaluation.total} checks pass.`
                    : `${evaluation.met} of ${evaluation.total} checks pass. ${evaluation.findings.length} open, worst first.`}
                </h2>
                <p>{destInfo.note}</p>
                <p className="cv-verdict-fine">
                  The ring is the share of these checks that passed, weighted by how much each one matters.
                  It is not a mark out of ten and it does not predict an employer's answer.
                </p>
              </div>
            </div>
          </div>

          {evaluation.findings.length > 0 && (
            <section className="cv-block">
              <h2 className="cv-h2">What to change</h2>
              <ul className="cv-finds">
                {evaluation.findings.map((f, i) => <FindingRow key={f.id} f={f} i={i} />)}
              </ul>
            </section>
          )}

          {parsed && parsed.certificates.length > 0 && (
            <section className="cv-block">
              <h2 className="cv-h2">Recognised on the CV</h2>
              <p className="cv-h-sub">Read from the text, with the date printed beside each one. Nothing was assumed.</p>
              <div className="cv-certs">
                {parsed.certificates.map((c) => (
                  <div className={'cv-cert' + (c.expired ? ' dead' : '')} key={c.id}>
                    <IconCircleCheck size={15} stroke={2.2} />
                    <span>{c.label}</span>
                    <em>{c.expires ? `valid to ${monthLabel(c.expires)}` : c.year ? `issued ${c.year}` : 'no date on it'}</em>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="cv-block">
            <h2 className="cv-h2">Postings you match most closely</h2>
            <p className="cv-h-sub">
              Ordered by how many of the requirements each posting states appear in your CV, then by
              whether the clinical area matches. This is a match against what a posting asks for.
              It is not a chance of being hired, and nobody can know that before you apply.
            </p>

            {!RANKABLE.has(dest) && (
              <div className="card pad cv-empty">
                <IconInfoCircle size={18} stroke={1.8} />
                <p>Nothing in the feed carries readable requirements for {destInfo.name} yet, so nothing there can be ranked.</p>
              </div>
            )}

            {RANKABLE.has(dest) && reqState === 'missing' && (
              <div className="card pad cv-empty">
                <IconInfoCircle size={18} stroke={1.8} />
                <p>
                  No requirement file has been built for {destInfo.name} yet, so its postings cannot be
                  ranked. {jobs && jobs.length ? `The feed holds ${jobs.length} postings there.` : ''}
                </p>
              </div>
            )}

            {RANKABLE.has(dest) && ranking && (
              <>
                {top.length > 0 ? (
                  <ul className="cv-matches">
                    {top.map((r, i) => (
                      <li key={r.job.id} className="cv-match" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                        <a href={r.job.url} target="_blank" rel="noopener noreferrer">
                          <div className="cv-match-main">
                            <h3>{r.job.title}</h3>
                            <p className="cv-match-sub">{r.job.employer}{r.job.city ? ` · ${r.job.city}` : ''}</p>
                            {r.missing.length > 0 && (
                              <p className="cv-match-miss">Not in your CV: {r.missing.slice(0, 3).join(', ')}{r.missing.length > 3 ? ` and ${r.missing.length - 3} more` : ''}</p>
                            )}
                            <div className="cv-match-tags">
                              {r.specMatch && <span className="tag teal">Same clinical area</span>}
                              {r.yearsRequired !== null && (
                                <span className="tag">{r.yearsOk ? `Meets ${r.yearsRequired}y asked` : `Asks ${r.yearsRequired}y`}</span>
                              )}
                              {r.job.salary && <span className="tag">Pay stated</span>}
                            </div>
                          </div>
                          <div className="cv-match-side">
                            <span className="cv-fit"><Counter value={r.met} /><span>/{r.total}</span></span>
                            <Bar pct={(r.met / r.total) * 100} tone={r.yearsOk === false ? 'amber' : 'teal'} />
                            <span className="cv-fit-label">requirements met</span>
                            <span className="cv-open">Open <IconExternalLink size={13} stroke={2} /></span>
                          </div>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="card pad cv-empty">
                    <IconInfoCircle size={18} stroke={1.8} />
                    <p>
                      {ranking.unrankable
                        ? `None of the ${ranking.unrankable} postings in the feed for ${destInfo.name} says what it requires in text that can be read, so none of them can be ranked. That is a gap in the postings, not in your CV.`
                        : `No postings in ${destInfo.name} are in the feed today.`}
                    </p>
                  </div>
                )}
                {top.length > 0 && ranking.unrankable > 0 && (
                  <p className="cv-h-sub cv-unranked">
                    {ranking.unrankable} more postings in {destInfo.name} are left out because nothing readable says what they require.
                    {ranking.belowLevel > 0 ? ` Another ${ranking.belowLevel} are aide or assistant posts, below the qualification on this CV.` : ''}
                    {ranking.source ? ` Requirement text came from ${ranking.source}.` : ''}
                  </p>
                )}
              </>
            )}
          </section>

          <section className="cv-block cv-cannot">
            <h2 className="cv-h2">What this cannot tell you</h2>
            <ul>
              {evaluation.cannotKnow.map((c) => <li key={c}>{c}</li>)}
            </ul>
          </section>

          {evaluation.notes.length > 0 && (
            <section className="cv-block">
              <h2 className="cv-h2">Worth knowing before you apply</h2>
              <ul className="cv-notes">
                {evaluation.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
