import React, { useEffect, useMemo, useState } from 'react';
import { IconArrowRight, IconCheck, IconCopy, IconExternalLink } from '@tabler/icons-react';
import { PATHWAY_PAGES, procedureSteps } from './pathways';
import {
  AIMS, Aim, PATHS, PathId, STAGES, Stage, composePlan, decodeAnswers, encodeAnswers,
} from './plan';

/**
 * The plan page: three questions, then one ordered route through pages the site already publishes.
 *
 * Nothing here is written per reader. The steps come from a pathway page's declared procedure, the
 * jobs feed's own count for a country, and the sections that exist; a step the site cannot back is
 * not drawn, and a destination with no pathway page gets a refusal rather than an empty plan.
 *
 * The answers live in the query string, so a plan is a link a student can send to a classmate and
 * reopen with no account. Nothing is stored and nothing is sent anywhere.
 */

const BASE = (import.meta as any).env?.BASE_URL || '/';

type JobsCounts = Partial<Record<PathId, number>>;

/** the country each path ends in, for the jobs step */
const COUNTRY: Record<PathId, RegExp> = {
  egypt: /^egypt$/i,
  snle: /saudi/i,
  nclex: /united states|usa/i,
  india: /india/i,
  jobs: /.*/,
};

export function Plan({ onGo }: { onGo: (name: string) => void }) {
  /* The address is the state. The page's answers live in the query string and nowhere else, so a
     plan survives a remount, a reload and a shared link, and there is no second copy of the answers
     that can disagree with the one in the address bar. */
  const readAnswers = () => (typeof window === 'undefined' ? { stage: null, path: null, aim: null } : decodeAnswers(window.location.search) || { stage: null, path: null, aim: null });
  const [answers, setAnswers] = useState<{ stage: Stage | null; path: PathId | null; aim: Aim | null }>(readAnswers);
  const [jobs, setJobs] = useState<JobsCounts>({});
  const [copied, setCopied] = useState(false);

  /* the jobs feed is the only thing here that has to be fetched: the pathways are already in the
     bundle, and a feed that fails simply means the jobs step is not added */
  useEffect(() => {
    let live = true;
    fetch(`${BASE}jobs/index.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live || !d) return;
        const counts: JobsCounts = {};
        for (const [path, re] of Object.entries(COUNTRY) as [PathId, RegExp][]) {
          const row = (d.countries || []).find((c: any) => re.test(String(c.name || '')));
          if (row && typeof row.count === 'number') counts[path] = row.count;
        }
        setJobs(counts);
      })
      .catch(() => { /* the jobs step is simply not offered */ });
    return () => { live = false; };
  }, []);

  const complete = answers.stage && answers.path && answers.aim;
  /* Whether the address asked for anything at all: a bare /plan/ is a first visit, a /plan/?path=saudi
     is a link this page cannot read, and the two deserve different sentences. */
  const askedSomething = typeof window !== 'undefined' && /[?&](stage|path|aim)=/.test(window.location.search);

  const result = useMemo(() => {
    if (!complete) return null;
    const page = PATHWAY_PAGES.find((p) => p.id === answers.path);
    const spine = page ? procedureSteps(page) : [];
    return composePlan(
      { stage: answers.stage!, path: answers.path!, aim: answers.aim! },
      {
        ...(page ? { pathway: { id: page.id, title: page.title, checked: page.checked, steps: spine } } : {}),
        jobsByPath: jobs,
        practiceByPath: {
          snle: { label: 'the Saudi SNLE bank', href: `${BASE}practice/` },
          nclex: { label: 'the NCLEX-RN bank', href: `${BASE}practice/` },
          egypt: { label: 'the practice bank', href: `${BASE}practice/` },
          india: { label: 'the NCLEX-RN bank', href: `${BASE}practice/` },
        },
        gulfCoursesHref: `${BASE}courses/`,
        jobsHref: `${BASE}jobs/`,
      },
    );
  }, [answers, complete, jobs]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch { /* a browser that refuses the clipboard leaves the address bar as the way to share */ }
  };

  const pick = <K extends 'stage' | 'path' | 'aim'>(key: K, value: string) => {
    const next = { ...answers, [key]: answers[key] === value ? null : value };
    if (next.stage && next.path && next.aim) {
      const q = encodeAnswers({ stage: next.stage, path: next.path, aim: next.aim });
      history.replaceState({}, '', `${location.pathname}?${q}`);
    } else {
      history.replaceState({}, '', location.pathname);
    }
    setAnswers(next);
  };

  return (
    <div className="plan-page">
      <div className="ui-head">
        <h1 className="ui-title">Build your plan</h1>
        <p className="ui-lede">
          Three answers, and the page puts the steps in order for you. Every step is a page NurseGulf
          already publishes, with the date it was checked. No account, and nothing you answer is sent anywhere.
        </p>
      </div>

      <p className="plan-what">
        The plan is not written per reader. Each step comes from a page NurseGulf already publishes: the
        ordered procedure on the pathway page for the destination you pick, the practice section that
        prepares the exam on it, the jobs feed's own count for the country, and the courses whose
        certificates are free. Where the site does not cover something yet, the plan says so instead of
        filling the gap, and where a step is written for a nurse who already holds the Egyptian
        registration, that is stated above the plan rather than hidden inside it.
      </p>

      <section className="plan-q" aria-label="Question one: where you are now">
        <h2 className="plan-q-h"><span className="plan-q-n">1</span>Where are you now?</h2>
        <div className="plan-chips">
          {STAGES.map((s) => (
            <button
              key={s.id}
              className={'plan-chip' + (answers.stage === s.id ? ' on' : '')}
              aria-pressed={answers.stage === s.id}
              onClick={() => pick('stage', s.id)}
            >
              <b>{s.label}</b>
              <span>{s.line}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="plan-q" aria-label="Question two: which path">
        <h2 className="plan-q-h"><span className="plan-q-n">2</span>Which path are you on?</h2>
        <div className="plan-chips">
          {PATHS.map((p) => (
            <button
              key={p.id}
              className={'plan-chip' + (answers.path === p.id ? ' on' : '')}
              aria-pressed={answers.path === p.id}
              onClick={() => pick('path', p.id)}
            >
              <b>{p.label}</b>
              <span>{p.line}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="plan-q" aria-label="Question three: what you are aiming at">
        <h2 className="plan-q-h"><span className="plan-q-n">3</span>What are you aiming at?</h2>
        <div className="plan-chips">
          {AIMS.map((a) => (
            <button
              key={a.id}
              className={'plan-chip' + (answers.aim === a.id ? ' on' : '')}
              aria-pressed={answers.aim === a.id}
              onClick={() => pick('aim', a.id)}
            >
              <b>{a.label}</b>
              <span>{a.line}</span>
            </button>
          ))}
        </div>
      </section>

      {!complete && (
        <p className="plan-wait">
          Answer all three and the plan appears here.{' '}
          {(() => {
            /* The number left is the number actually unset. The old line printed "Two to go."
               for any answer at all, so it still said two after the second one. */
            const left = 3 - [answers.stage, answers.path, answers.aim].filter(Boolean).length;
            return left === 2 ? 'Two to go.' : left === 1 ? 'One to go.' : '';
          })()}
        </p>
      )}

      {/* An address the page cannot read - a mistyped or stale shared link - used to render an empty
          area under the heading, which reads as a broken site rather than as a bad link. The three
          questions are still above; this says why nothing followed them. */}
      {!complete && (
        <section className="plan-refusal" aria-live="polite">
          <h2 className="plan-refusal-h">Nothing to show yet</h2>
          <p>
            {askedSomething
              ? 'That link did not carry three answers this page recognises, so there is no plan to show. Pick the three above and it will build one.'
              : 'Pick the three above and this page will put the steps in order for you.'}
          </p>
        </section>
      )}

      {result && 'refusal' in result && (
        <section className="plan-refusal" aria-live="polite">
          <h2 className="plan-refusal-h">No plan for that combination</h2>
          <p>{result.refusal}</p>
          <button className="btn s" onClick={() => onGo('jobs')}>Open the jobs feed <IconArrowRight size={16} stroke={2} /></button>
        </section>
      )}

      {result && 'plan' in result && (
        <section className="plan-out" aria-live="polite">
          <div className="plan-out-head">
            <h2>{result.plan.title}</h2>
            <button className="btn s" onClick={copyLink}>
              {copied ? <IconCheck size={16} stroke={2} /> : <IconCopy size={16} stroke={2} />}
              {copied ? 'Link copied' : 'Copy this plan as a link'}
            </button>
          </div>
          <p className="plan-out-from">
            Composed from the page "{result.plan.composedFrom.page}"
            {result.plan.composedFrom.checked ? `, checked ${result.plan.composedFrom.checked}` : ''}. {result.plan.steps.length} {result.plan.steps.length === 1 ? 'step' : 'steps'}.
          </p>

          {result.plan.prerequisite && (
            <div className="plan-prereq">
              <h3>Before you start</h3>
              <p>{result.plan.prerequisite}</p>
            </div>
          )}

          <ol className="plan-steps">
            {result.plan.steps.map((s) => (
              <li key={`${s.n}-${s.title}`} className={'plan-step kind-' + s.kind}>
                <span className="plan-step-n">{s.n}</span>
                <div className="plan-step-body">
                  <h3>{s.title}</h3>
                  <p>{s.why}</p>
                  {s.gap && <p className="plan-step-gap">Open on the pathway page: {s.gap}</p>}
                  <div className="plan-step-foot">
                    {s.href && (
                      <a className="plan-step-go" href={s.href}>
                        Open it <IconExternalLink size={14} stroke={2} />
                      </a>
                    )}
                    {s.checked && (
                      <span className="plan-step-checked">
                        {s.checkedFrom === 'step' ? 'Checked' : 'Pathway page checked'} {s.checked}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          {result.plan.notes && result.plan.notes.length > 0 && (
            <div className="plan-notes">
              <h3>Worth knowing before you start</h3>
              {result.plan.notes.map((n) => (
                <p key={n.title}><b>{n.title}.</b> {n.text}</p>
              ))}
            </div>
          )}

          <p className="plan-standing">{result.plan.standing}</p>
        </section>
      )}
    </div>
  );
}
