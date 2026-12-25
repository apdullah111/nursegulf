import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle, IconArrowRight, IconCircleCheck, IconExternalLink, IconFileText, IconInfoCircle, IconSparkles,
} from '@tabler/icons-react';
import { Bar, Counter, Tilt, reducedMotion } from './motion';
import { parseCV, type ParsedCV } from './cv/parse';
import { CANNOT_KNOW, evaluate, rankPostings, type CvProfile, type Evaluation, type Ranking, type ReqFile } from './cv/score';
import { readGeneral } from './cv/general';
import { DESTINATIONS, type Destination } from './cv/requirements';
import { loadJobs, loadManifest, type Job } from './jobs';
import { englishOnly } from './english';
import './cv.css';

const BASE = (import.meta as any).env?.BASE_URL || '/';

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

/** A requirement set's build time as a date a person reads: "12 Dec 2026". The set is rebuilt from
    the postings in the feed, so this is the day the text below was read from them - the freshness
    fact the section was missing, and the one a reader needs before trusting a requirement. */
const reqDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** The country card's heading. Counts at two or more checks, the single check by name at one,
    and the country's state at none: "0 of 0 checks pass" is not a sentence a reader should meet. */
function countryHeading(e: Evaluation): string {
  const name = e.destinationName;
  const poss = /s$/.test(name) ? `${name}'` : `${name}'s`;
  const open = e.findings.length;
  if (e.total >= 2) {
    return e.met === e.total
      ? `All ${e.total} country checks pass.`
      : `${e.met} of ${e.total} country checks pass. ${open} open.`;
  }
  if (e.total === 1) {
    const only = e.checks[0];
    return e.met === 1
      ? `One check of ${poss} own: ${only.label}, and your CV meets it.`
      : `One check of ${poss} own: ${only.label} is missing.`;
  }
  /* "Nothing about Ireland could be checked yet" sat above a ranked list of its postings. What
     has not been checked is the country's own registration rules; the postings are compared
     below, and the heading should say the narrower true thing. */
  return `No guide to ${poss} own registration rules is scored here yet.`;
}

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
  // No country to start with: the first reading is the CV on its own, and a country is an overlay
  // the visitor asks for rather than the frame everything is read through.
  const [dest, setDest] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParsedCV | null>(null);
  const [profile, setProfile] = useState<CvProfile | null>(null);
  const [req, setReq] = useState<ReqFile | null>(null);
  const [reqState, setReqState] = useState<'idle' | 'loading' | 'missing' | 'ok'>('idle');
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [feedState, setFeedState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  /** Which countries the picker offers is a fact about the served jobs feed, not a list written
      into the page: a country appears only when the feed carries a posting for it today. It is a
      Map because the picker needs the name the feed gives the country, not only its code. */
  const [offered, setOffered] = useState<Map<string, string> | null>(null);
  /** Which countries have a requirement set, read from cv/sets.json - written at build time from the
      files that are in the tree. The page never learns this by asking for cv/req-<CC>.json and
      seeing what answers: a pruned file can still answer 200 from a CDN edge, and a page that
      probes would then show a country a set built from a file that no longer exists. */
  const [sets, setSets] = useState<Set<string> | null>(null);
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

  useEffect(() => {
    let live = true;
    loadManifest()
      .then((s) => {
        if (!live) return;
        if (s.kind === 'ok') {
          setOffered(new Map(
            s.feed.countries
              .filter((c) => Number((c as { count?: number }).count ?? c.jobs.length) > 0)
              .map((c) => [c.code, c.name] as [string, string]),
          ));
        } else { setOffered(new Map()); }
      })
      .catch(() => { if (live) setOffered(new Map()); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    fetch(BASE + 'cv/sets.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        const list = d && Array.isArray(d.sets) ? d.sets.map((s: { code?: string }) => String(s.code || '')).filter(Boolean) : [];
        setSets(new Set(list));
      })
      .catch(() => { if (live) setSets(new Set()); });
    return () => { live = false; };
  }, []);

  /* The picker is the feed's country list, not a list kept by hand. Until 18 December it was
     DESTINATIONS filtered by the feed, and DESTINATIONS is a hand-kept array: Switzerland, India and
     Italy had postings a reader could browse and no entry, so the page could not be told about them
     and nothing on it said why. That is the same defect as a hardcoded carry or a hardcoded
     snapshot - a list that has to be kept in step with data by hand, with nothing comparing the two.
     DESTINATIONS keeps its order, so the familiar countries stay where they are, and any country with
     postings that is not in it is appended. A country with postings and no set already renders the
     honest "no requirement set yet" panel, so an appended country can only produce a true statement. */
  const destinations = useMemo<Destination[]>(() => {
    if (offered === null) return [];
    const known = DESTINATIONS.filter((d) => offered.has(d.code));
    const inList = new Set(DESTINATIONS.map((d) => d.code));
    const extra: Destination[] = [];
    offered.forEach((name, code) => {
      if (inList.has(code)) return;
      extra.push({ code, name: name || code, route: '', documented: false, note: '' });
    });
    return [...known, ...extra];
  }, [offered]);

  const destInfo = destinations.find((d) => d.code === dest) || null;

  useEffect(() => {
    if (!parsed || !dest) { setReq(null); setReqState('idle'); return; }
    // No set for this country: say so from the list, without asking for a file that is not there.
    if (sets && !sets.has(dest)) { setReq(null); setReqState('missing'); return; }
    if (!sets) { setReq(null); setReqState('loading'); return; }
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
  }, [dest, !!parsed, sets]);

  useEffect(() => {
    if (!parsed || !dest) return;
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

  const general = useMemo(() => (parsed ? readGeneral(parsed) : null), [parsed]);
  const evaluation = useMemo(() => (parsed && dest ? evaluate(parsed, dest, profile, destInfo?.name) : null), [parsed, dest, profile, destInfo]);
  const ranking: Ranking | null = useMemo(
    () => (parsed && jobs && dest && reqState === 'ok' && req ? rankPostings(parsed, jobs, req, dest) : null),
    [parsed, jobs, req, dest, reqState],
  );

  const run = useCallback((raw: string) => {
    const p = parseCV(raw);
    setParsed(p);
    requestAnimationFrame(() => outRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }));
  }, []);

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

  return (
    <section className="cv">
      <header className="cv-head">
        <span className="eyebrow"><span className="dot" />CV check</span>
        <h1>What your CV already proves</h1>
        <p className="sub">
          First the CV on its own: what a reader sees in the first ten seconds, what is missing, and
          what is vague. Then, if you are applying to a particular country, what that country's
          postings ask for. Every line below names what it came from. Nothing here guesses.
        </p>
      </header>

      <div className="card pad cv-input">
        <div className="cv-input-head">
          <h2><IconFileText size={18} stroke={1.8} /> Your CV</h2>
          <span className="cv-hint">Pasted as text. Nothing leaves this browser.</span>
        </div>
        <textarea
          className="cv-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste your whole CV here. Select everything on your CV and paste it in one go."
          rows={10}
          aria-label="CV text"
        />
        <div className="cv-input-foot">
          <button className="btn p cv-run" onClick={() => run(text)} disabled={!text.trim()}>
            <IconSparkles size={16} stroke={2} />Read it<IconArrowRight size={16} stroke={2} />
          </button>
        </div>
        {/* section warnings are about the reading that was skipped when the script is not covered */}
        {!parsed?.scriptUnsupported && parsed?.problems.map((p) => <p className="cv-problem" key={p}><IconInfoCircle size={15} stroke={2} />{p}</p>)}
      </div>

      <div ref={outRef} className="cv-out" />

      {parsed && parsed.scriptUnsupported && (
        <div className="card pad cv-verdict">
          <div className="cv-verdict-copy">
            <h2>This page is written in a script the reader does not cover</h2>
            <p>
              The reader handles English and Arabic. Most of the letters here are neither, so it
              cannot say anything true about this CV, and it will not show a score: a low number
              would be about the script, not about the CV.
            </p>
            <p className="cv-verdict-fine">
              Paste an English or Arabic version, or the English section headings with your roles,
              dates and certificates under them.
            </p>
          </div>
        </div>
      )}

      {parsed && general && !parsed.scriptUnsupported && (
        <>
          <div className="card pad cv-verdict">
            <div className="cv-verdict-top">
              <div className="cv-verdict-num">
                <Ring pct={general.percent} />
                <div className="cv-verdict-mid">
                  <strong className={`${general.met}/${general.total}`.length > 4 ? 'long' : ''}><Counter value={general.met} /><span>/{general.total}</span></strong>
                  <em>checks</em>
                </div>
              </div>
              <div className="cv-verdict-copy">
                <h2>{general.headline}</h2>
                <p>
                  {general.met} of {general.total} things any reader of a nursing CV looks for, decided
                  from your own text. No country is applied to this part.
                </p>
                <p className="cv-verdict-fine">
                  The ring is the share of these checks that passed, weighted by how much each one
                  matters. It is not a mark out of ten and it does not predict an employer's answer.
                </p>
              </div>
            </div>
          </div>

          {general.findings.length > 0 && (
            <section className="cv-block">
              <h2 className="cv-h2">What to change</h2>
              <ul className="cv-finds">
                {general.findings.map((f, i) => <FindingRow key={f.id} f={f} i={i} />)}
              </ul>
            </section>
          )}

          {parsed.certificates.length > 0 && (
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

          <section className="cv-block cv-cannot">
            <h2 className="cv-h2">What this cannot tell you</h2>
            <ul>
              {CANNOT_KNOW.map((c) => <li key={c}>{c}</li>)}
            </ul>
          </section>
        </>
      )}

      <section className="cv-block cv-country">
        <h2 className="cv-h2">Against a country, if you are applying to one</h2>
        <p className="cv-h-sub">
          Optional. The reading above is the CV on its own. Pick a country to add what its own
          postings ask for, and where this CV falls short of them.
        </p>

        <div className="cv-dest" role="group" aria-label="Where you are applying">
          <span className="cv-dest-label">Applying to</span>
          {offered === null && <span className="cv-dest-note">Reading the country list…</span>}
          {offered !== null && destinations.map((d) => (
            <button
              key={d.code}
              className={'cv-chip' + (d.code === dest ? ' on' : '')}
              aria-pressed={d.code === dest}
              onClick={() => setDest(dest === d.code ? null : d.code)}
            >
              {d.name}
            </button>
          ))}
          {dest && <button className="cv-chip cv-chip-clear" onClick={() => setDest(null)}>Clear</button>}
        </div>

      {dest && evaluation && parsed && !parsed.scriptUnsupported && (
        <>
          <div className="card pad cv-verdict">
            <div className="cv-verdict-top">
              {evaluation.total >= 2 && (
                <div className="cv-verdict-num">
                  <Ring pct={evaluation.percent} />
                  <div className="cv-verdict-mid">
                    <strong className={`${evaluation.met}/${evaluation.total}`.length > 4 ? 'long' : ''}><Counter value={evaluation.met} /><span>/{evaluation.total}</span></strong>
                    <em>country checks</em>
                  </div>
                </div>
              )}
              <div className="cv-verdict-copy">
                {/* The ring and this line are the same statement, in the same numbers, so they
                    cannot read as a contradiction at a glance. Below two country checks there is
                    no ring to agree with, so the line carries the whole case. */}
                <h2>{countryHeading(evaluation)}</h2>
                {destInfo?.note ? <p>{destInfo.note}</p> : null}
                {req?.built_at ? (
                  <p className="cv-req-date">
                    The requirement text on this page was read from the {destInfo?.name} postings in the feed on{' '}
                    <b>{reqDate(req.built_at)}</b>.
                  </p>
                ) : null}
                {evaluation.before.length > 0 && (
                  <ul className="cv-before">
                    {evaluation.before.map((b) => (
                      <li key={b.id}>
                        <strong>Before you apply</strong>
                        {` ${b.label}. ${b.count} of ${b.total} ${b.segment} mention it.`}
                      </li>
                    ))}
                  </ul>
                )}
                {evaluation.total >= 2 && (
                  <p className="cv-verdict-fine">
                    The ring is the share of this country's own checks that passed. It is not a mark out of
                    ten and it does not predict an employer's answer.
                  </p>
                )}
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

          <section className="cv-block">
            <h2 className="cv-h2">Postings you match most closely</h2>
            <p className="cv-h-sub">
              Ordered by how many of the requirements each posting states appear in your CV, then by
              whether the clinical area matches. This is a match against what a posting asks for.
              It is not a chance of being hired, and nobody can know that before you apply.
            </p>

            {dest && reqState === 'loading' && (
              <div className="card pad cv-empty">
                <IconInfoCircle size={18} stroke={1.8} />
                <p>Reading what the {destInfo?.name} postings ask for…</p>
              </div>
            )}

            {dest && reqState === 'missing' && (
              <div className="card pad cv-empty">
                <IconInfoCircle size={18} stroke={1.8} />
                <p>
                  We have postings for {destInfo?.name} but no requirement set yet, so they cannot be
                  ranked here.
                </p>
              </div>
            )}

            {dest && ranking && reqState !== 'loading' && (
              <>
                {top.length > 0 ? (
                  <ul className="cv-matches">
                    {top.map((r, i) => (
                      <li key={r.job.id} className="cv-match" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                        <a href={r.job.url} target="_blank" rel="noopener noreferrer">
                          <div className="cv-match-main">
                            <h3>{englishOnly(r.job.title)}</h3>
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
                      {reqState === 'missing'
                        ? `The requirement file for ${destInfo?.name} has not been built yet, so its postings cannot be ranked here.`
                        : ranking.noRecord > 0
                          ? `No requirement record exists for ${ranking.noRecord} of the ${ranking.feedTotal} postings in the feed for ${destInfo?.name}, so they cannot be ranked here.`
                          : ranking.thin > 0
                            ? `None of the ${ranking.thin} postings in the feed for ${destInfo?.name} states two requirements in text that can be read, so none of them can be ranked. That is a gap in the postings, not in your CV.`
                            : `No postings in ${destInfo?.name} are in the feed today.`}
                    </p>
                  </div>
                )}
                {top.length > 0 && (ranking.noRecord > 0 || ranking.thin > 0 || ranking.belowLevel > 0) && (
                  <p className="cv-h-sub cv-unranked">
                    {ranking.thin > 0 ? `${ranking.thin} more postings in ${destInfo?.name} are left out because the requirement text we hold states fewer than two requirements.` : ''}
                    {ranking.noRecord > 0 ? `${ranking.thin > 0 ? ' ' : ''}${ranking.noRecord} more have no requirement record yet.` : ''}
                    {ranking.belowLevel > 0 ? ` Another ${ranking.belowLevel} are aide or assistant posts, below the qualification on this CV.` : ''}
                    {ranking.source ? ` Requirement text came from ${ranking.source}.` : ''}
                  </p>
                )}
              </>
            )}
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
    </section>
  );
}
