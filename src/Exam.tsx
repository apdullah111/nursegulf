import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Answer, Bank, Item, isCorrect, markSeen } from './bank';
import { SPECS, TrackId, sectionMeta } from './taxonomy';
import { ItemView } from './ItemView';

export type ExamState = {
  key: string;
  track: TrackId;
  title: string;
  itemIds: string[];
  index: number;
  answers: Record<string, Answer>;
  flags: Record<string, boolean>;
  startedAt: number;
  deadline: number;
  breakUsed: boolean;
  phase: 'exam' | 'break';
  /** which part of a multi-part exam is running (0-based) */
  part: number;
  /** wall-clock time the break ends; only set while phase === 'break' */
  breakEndsAt?: number;
  /** which shell runs this attempt: the SNLE simulation shell or the general exam shell */
  shell?: 'snle' | 'app';
};

export type ExamResult = {
  track: TrackId;
  title: string;
  itemIds: string[];
  answers: Record<string, Answer>;
  startedAt: number;
  finishedAt: number;
  reason: 'submitted' | 'timeout';
};

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

type Props = {
  bank: Bank;
  initial: ExamState;
  onPersist: (state: ExamState) => void;
  onFinish: (result: ExamResult) => void;
  onExit: () => void;
};

export function Exam({ bank, initial, onPersist, onFinish, onExit }: Props) {
  const [state, setState] = useState<ExamState>(initial);
  const [review, setReview] = useState(false);
  const [confirm, setConfirm] = useState(false);

  // the browser back gesture asks the same question instead of dropping him somewhere else
  useEffect(() => {
    const ask = () => setLeave(true);
    window.addEventListener('ng:exit-ask', ask);
    return () => window.removeEventListener('ng:exit-ask', ask);
  }, []);
  const [leave, setLeave] = useState(false);
  const [now, setNow] = useState(Date.now());
  const finished = useRef(false);

  const items = useMemo(
    () => state.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean) as Item[],
    [state.itemIds, bank],
  );
  const spec = SPECS[state.track];
  // the shell is decided when the attempt is created: an all-MCQ Gulf attempt is the SNLE
  // simulation, a Gulf case set runs here as a case study. Older stored attempts fall back to
  // the track rule.
  const snle = (state.shell ?? (state.track === 'gulf' ? 'snle' : 'app')) === 'snle';
  const shellCls = 'ex-shell' + (snle ? ' snle' : '');
  const item = items[state.index];
  // A case set is one short linked run, not a two-part simulation: it never shows a part counter.
  const multiPart = spec.parts.length > 1 && !item?.caseId;
  const part = Math.min(state.part ?? 0, spec.parts.length - 1);
  const left = state.deadline - now;
  const breakLeft = state.breakEndsAt ? state.breakEndsAt - now : spec.breakMinutes * 60000;

  const update = (patch: Partial<ExamState>) => setState((prev) => ({ ...prev, ...patch }));

  useEffect(() => { onPersist(state); }, [state]);
  useEffect(() => { markSeen([state.itemIds[0]]); }, []);

  // clock
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const finish = (reason: 'submitted' | 'timeout') => {
    if (finished.current) return;
    finished.current = true;
    onFinish({
      track: state.track,
      title: state.title,
      itemIds: state.itemIds,
      answers: state.answers,
      startedAt: state.startedAt,
      finishedAt: Date.now(),
      reason,
    });
  };

  const endBreak = () => {
    if (multiPart) {
      const nextPart = Math.min(part + 1, spec.parts.length - 1);
      const mins = spec.parts[nextPart]?.minutes ?? spec.timeLimitMinutes;
      update({ phase: 'exam', part: nextPart, deadline: Date.now() + mins * 60000, breakEndsAt: undefined });
    } else {
      update({ phase: 'exam', breakEndsAt: undefined });
    }
  };

  useEffect(() => {
    if (left <= 0 && state.phase === 'exam') finish('timeout');
  }, [left, state.phase]);

  // the break runs its own countdown and hands back to the exam on its own
  useEffect(() => {
    if (state.phase === 'break' && breakLeft <= 0) endBreak();
  }, [breakLeft, state.phase]);

  // back button stays inside the exam
  useEffect(() => {
    const guard = () => {
      window.history.pushState({ exam: true }, '', location.pathname + location.search);
      setLeave(true);
    };
    window.history.pushState({ exam: true }, '', location.pathname + location.search);
    window.addEventListener('popstate', guard);
    return () => window.removeEventListener('popstate', guard);
  }, []);

  if (!item) return <div className="ex-shell" />;
  // Defence in depth for the SNLE shell: it may only ever show a four-option MCQ.
  if (snle && item.itemType !== 'mcq') {
    return (
      <div className={shellCls}>
        <div className="ex-top">
          <div className="ex-brand">{state.title}</div>
          <div className="ex-top-right"><span className="ex-badge">Question {state.index + 1} of {items.length}</span></div>
        </div>
        <div className="ex-main"><p>This question type is not part of the SNLE exam.</p></div>
        <div className="ex-foot"><span>Original practice items</span><span className="ex-page">Page {state.index + 1}/{items.length}</span></div>
      </div>
    );
  }

  const caseId = item.caseId;
  const caseItems = caseId ? items.filter((i) => i.caseId === caseId) : [];
  const casePos = caseId ? caseItems.findIndex((i) => i.id === item.id) + 1 : 0;
  const answered = Object.entries(state.answers).filter(([id, a]) => {
    const it = items.find((x) => x.id === id);
    if (!it || a === null) return false;
    return Array.isArray(a) ? a.some((x) => x >= 0) : true;
  }).length;
  const flagged = Object.values(state.flags).filter(Boolean).length;
  const last = state.index === items.length - 1;
  const accent = caseId ? 'orange' : 'teal';

  const setAnswer = (a: Answer) => update({ answers: { ...state.answers, [item.id]: a } });
  const go = (i: number) => { update({ index: i }); setReview(false); };

  const breakAt = spec.parts.length > 1 ? spec.parts[0].items : spec.breakAfterItem;
  const next = () => {
    const nextIndex = state.index + 1;
    if (breakAt && !state.breakUsed && nextIndex === breakAt && nextIndex < items.length) {
      update({ index: nextIndex, breakUsed: true, phase: 'break', breakEndsAt: Date.now() + spec.breakMinutes * 60000 });
      return;
    }
    update({ index: nextIndex });
  };

  if (state.phase === 'break') {
    return (
      <div className={shellCls}>
        <div className="ex-top">
          <div className="ex-brand">{state.title}</div>
          <div className="ex-top-right">
            <span className="ex-badge teal">Break</span>
          </div>
        </div>
        <div className="ex-rule" />
        <div className="ex-break">
          <h2>Scheduled break</h2>
          <p>You have {spec.breakMinutes} minutes. {multiPart ? `Part ${part + 2} of ${spec.parts.length} starts on its own when the break ends, with a full ${spec.parts[part + 1]?.minutes ?? 120} minutes.` : 'The five-hour limit includes this break.'}</p>
          <p className="ex-break-clock" role="timer" aria-label="Break remaining">{fmt(breakLeft)}</p>
          <button className="ex-btn primary" onClick={endBreak}>End break and start {multiPart ? `part ${part + 2}` : 'the exam'}</button>
        </div>
        <div className="ex-foot">
          <span>Original practice item · not a past exam question</span>
          <span className="ex-page">Break</span>
        </div>
      </div>
    );
  }

  return (
    <div className={shellCls}>
      <div className="ex-top">
        <div className="ex-brand">{state.title}</div>
        <div className="ex-top-right">
          {multiPart && <span className="ex-part">Part {part + 1} of {spec.parts.length}</span>}
          {caseId
            ? <span className="ex-badge pill">Case Study Screen {casePos} of {caseItems.length}</span>
            : snle
              ? <span className="ex-badge snle-count">Question {state.index + 1} of {items.length}</span>
              : <span className="ex-badge teal">Item: {state.index + 1}</span>}
          <span className={'ex-clock' + (left < 300000 ? ' low' : '')} role="timer" aria-label="Time remaining">{fmt(left)}</span>
          <button className="ex-exit" onClick={() => setLeave(true)} aria-label="Exit the exam">
            <span aria-hidden="true">x</span> Exit exam
          </button>
        </div>
      </div>
      <div className={'ex-rule ' + accent} />

      <div className="ex-body">
        <div className="ex-gutter" aria-hidden />
        <main className="ex-main">
          {caseId ? (
            <CaseScreen bank={bank} item={item} answer={state.answers[item.id] ?? null} onChange={setAnswer} />
          ) : (
            <div className="ex-single">
              <ItemView item={item} answer={state.answers[item.id] ?? null} onChange={setAnswer} mode="exam" />
            </div>
          )}
        </main>
      </div>

      <div className="ex-nav">
        <span className="ex-part">{answered} answered · {flagged} flagged</span>
        <div className="ex-nav-btns">
          <button className="ex-btn" disabled={state.index === 0} onClick={() => go(state.index - 1)}>Previous</button>
          <button className={'ex-btn' + (state.flags[item.id] ? ' on' : '')} onClick={() => update({ flags: { ...state.flags, [item.id]: !state.flags[item.id] } })}>
            {state.flags[item.id] ? 'Unflag' : 'Flag'}
          </button>
          <button className="ex-btn" onClick={() => setReview(true)}>Review</button>
          {last ? (
            <button className="ex-btn primary" onClick={() => setConfirm(true)}>Submit exam</button>
          ) : (
            <button className="ex-btn primary" onClick={next}>Next</button>
          )}
        </div>
      </div>

      <div className="ex-foot">
        <span className="ex-mode">NurseGulf exam simulation</span>
        <span>Original practice items · written to the published blueprint, not past exam questions</span>
        <span className="ex-page">Page {state.index + 1}/{items.length}</span>
      </div>

      {review && (
        <div className="ex-panel">
          <div className="ex-top">
            <div className="ex-brand">Review</div>
            <div className="ex-top-right">
              <span className="ex-clock">{fmt(left)}</span>
              <button className="ex-btn" onClick={() => setReview(false)}>Return to question</button>
            </div>
          </div>
          <div className={'ex-rule ' + accent} />
          <div className="ex-panel-body">
            <p className="ex-panel-count">{answered} of {items.length} answered · {flagged} flagged</p>
            <div className="ex-grid">
              {items.map((it, k) => {
                const a = state.answers[it.id];
                const isAns = a !== null && a !== undefined && (!Array.isArray(a) || a.some((x) => x >= 0));
                return (
                  <button
                    key={it.id}
                    className={'ex-cell' + (isAns ? ' ans' : '') + (k === state.index ? ' cur' : '') + (state.flags[it.id] ? ' flag' : '') + (it.caseId ? ' case' : '')}
                    onClick={() => go(k)}
                  >
                    {k + 1}
                  </button>
                );
              })}
            </div>
            <div className="ex-legend">
              <span><i className="ans" />Answered</span>
              <span><i />Not answered</span>
              <span><i className="case" />Case study screen</span>
              <span>Dot = flagged</span>
            </div>
            <div className="ex-panel-actions">
              <button className="ex-btn" onClick={() => setReview(false)}>Return to question</button>
              <button className="ex-btn primary" onClick={() => setConfirm(true)}>Submit exam</button>
              <button className="ex-btn quiet" onClick={() => setLeave(true)}>Exit the exam</button>
            </div>
          </div>
        </div>
      )}

      {confirm && (
        <div className="ex-overlay">
          <div className="ex-dialog">
            <h3>Submit exam?</h3>
            <p>
              {items.length - answered > 0
                ? `${items.length - answered} question${items.length - answered > 1 ? 's are' : ' is'} unanswered and will be scored as incorrect.`
                : 'All questions are answered.'}
              {flagged > 0 ? ` ${flagged} flagged.` : ''} You cannot return to the exam after submitting.
            </p>
            <div className="ex-dialog-row">
              <button className="ex-btn" onClick={() => setConfirm(false)}>Return to exam</button>
              <button className="ex-btn primary" onClick={() => finish('submitted')}>Submit exam</button>
            </div>
          </div>
        </div>
      )}

      {leave && (
        <div className="ex-overlay">
          <div className="ex-dialog">
            <h3>Exit the exam?</h3>
            <p>Leaving now <b>abandons this attempt</b>. Nothing you have answered is scored and this mock is not saved. You will go back to the Mock exam screen, where you can start a fresh attempt.</p>
            <div className="ex-dialog-row">
              <button className="ex-btn primary" onClick={() => setLeave(false)}>Stay in the exam</button>
              <button className="ex-btn" onClick={() => onExit()}>Exit and abandon</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3));

function overlap(a: string, b: string) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  A.forEach((w) => { if (B.has(w)) shared += 1; });
  return shared / A.size;
}

const instructionLine = (stem: string) => {
  const parts = stem.split(/(?<=[.?])\s+/);
  const hit = [...parts].reverse().find((p) => /\b(click|select|choose|highlight)\b/i.test(p));
  return (hit || '').trim();
};

function CaseScreen({ bank, item, answer, onChange }: { bank: Bank; item: Item; answer: Answer; onChange: (a: Answer) => void }) {
  const study = bank.cases.find((c) => c.id === item.caseId);
  const [tab, setTab] = useState(0);
  const exhibits = study?.exhibits || [];
  const active = exhibits[Math.min(tab, Math.max(0, exhibits.length - 1))];
  const meta = sectionMeta(item.track, item.section);
  const caseStem = study?.stem || '';
  const head = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6).join(' ');
  const dupe = caseStem.length > 40 && (overlap(item.stem, caseStem) > 0.4 || (item.stem.length > 60 && head(item.stem) === head(caseStem)));
  const askOnly = (() => {
    const parts = item.stem.trim().split(/(?<=[.?])\s+/).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 1] : item.stem.trim();
  })();
  const lead = item.itemType === 'highlight' ? (dupe ? instructionLine(item.stem) : '') : askOnly;
  return (
    <div className="ex-case">
      <div className="ex-case-left">
        <p className="ex-case-stem">{study?.stem || ''}</p>
        {exhibits.length > 0 && (
          <div className="ex-notes">
            <div className="ex-notes-tabs" role="tablist">
              {exhibits.map((e, i) => (
                <button
                  key={e.label}
                  role="tab"
                  aria-selected={i === tab}
                  className={'ex-notes-tab' + (i === tab ? ' on' : '')}
                  onClick={() => setTab(i)}
                >
                  {e.label}
                </button>
              ))}
            </div>
            <div className="ex-notes-body" role="tabpanel">
              {active?.body.split('\n').map((line, i) => <p key={i}>{line}</p>)}
            </div>
          </div>
        )}
      </div>
      <div className="ex-case-right">
        {lead && <p className="ex-instr"><span className="ex-arrow" aria-hidden>➤</span><span>{lead}</span></p>}
        <ItemView item={item} answer={answer} onChange={onChange} mode="exam" hideContext />
        <p className="ex-meta">{meta.short} · {item.topic.replace(/_/g, ' ')}</p>
      </div>
    </div>
  );
}
