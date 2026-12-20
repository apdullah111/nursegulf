import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Answer, Bank, Item, markSeen } from './bank';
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
  /** the time this part's clock was given, in ms: what "time ran out" is measured against. A
      deadline alone cannot say it, because a resumed attempt rebuilds its deadline from the time
      that was left rather than from the start. */
  limitMs?: number;
  breakUsed: boolean;
  phase: 'exam' | 'break';
  /** which part of a multi-part exam is running (0-based) */
  part: number;
  /** wall-clock time the break ends; only set while phase === 'break' */
  breakEndsAt?: number;
  /** which shell runs this attempt: the SNLE simulation shell or the general exam shell */
  shell?: 'snle' | 'nclex' | 'app';
  /** set when the candidate left on purpose: the attempt is kept but does not reopen by itself */
  paused?: boolean;
  /** time left on the exam clock when the attempt was paused; resume rebuilds the deadline from it */
  remainingMs?: number;
  /** time left in a scheduled break when the attempt was paused */
  breakRemainingMs?: number;
  /** set at the start of an attempt and cleared when it is paused or finished: only a live attempt
      may reopen by itself, and only on a reload */
  live?: boolean;
  /** minutes per block in a two-block shell: the attempt's own minutes split in half */
  blockMinutes?: number;
};

export type ExamResult = {
  track: TrackId;
  title: string;
  itemIds: string[];
  answers: Record<string, Answer>;
  startedAt: number;
  finishedAt: number;
  reason: 'submitted' | 'timeout';
  /** the moment the clock reached zero, for a run that ended by timeout */
  deadline?: number;
  /** the time the clock was given, for a run that ended by timeout */
  limitMs?: number;
  /** which block ran out and how many the paper has, so a multi-block timeout is not described as
      the whole paper's limit */
  part?: number;
  blocks?: number;
  /** Why at least one question came back without a key, when one did. A session that ended is a
      different thing from a key that was asked for and did not arrive: the reader can act on the
      first and not on the second, and the result screen says which it was. Recorded at submit, so
      it survives a reload and a later sign-in. */
  keyGap?: 'session' | 'keys';
};

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

/**
 * How many selections a multiple-response item allows.
 * The delivery client shows a "Maximum Selections" dialog when the candidate tries to pick one
 * more than the item permits, and the item's own instruction is what states the number
 * ("Select the 3 findings that require follow-up"). 0 means no stated maximum.
 */
export function maxSelections(item: Item): number {
  if (item.itemType !== 'sata') return 0;
  const m = /select\s+(?:the\s+)?(\d+|two|three|four|five|six|seven)\b/i.exec(item.stem);
  if (!m) return 0;
  const key = m[1].toLowerCase();
  return WORDS[key] ?? (Number(key) || 0);
}

const hasAnswer = (a: Answer | undefined) => {
  if (a === null || a === undefined) return false;
  return Array.isArray(a) ? a.some((x) => x >= 0) : true;
};

type Props = {
  bank: Bank;
  initial: ExamState;
  onPersist: (state: ExamState) => void;
  onFinish: (result: ExamResult) => void;
  onExit: () => void;
  /** leave the exam and keep the attempt saved, so the mock screen can offer it back */
  onLeave?: () => void;
};

export function Exam({ bank, initial, onPersist, onFinish, onExit, onLeave }: Props) {
  const [state, setState] = useState<ExamState>(initial);
  const [now, setNow] = useState(Date.now());
  const [dialog, setDialog] = useState<null | 'unanswered' | 'max' | 'end' | 'exit'>(null);
  /** the time band last announced in text; 0 when none is showing */
  const [alertBand, setAlertBand] = useState(0);
  /** the clock reached zero: the shell says so before the result does */
  const [timeUp, setTimeUp] = useState(false);
  const [calc, setCalc] = useState(false);
  /** struck-out options, per item: the delivery client lets you strike a choice to rule it out */
  const [strikes, setStrikes] = useState<Record<string, number[]>>({});
  const [gateOpen, setGateOpen] = useState(true);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const finished = useRef(false);

  const items = useMemo(
    () => state.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean) as Item[],
    [state.itemIds, bank],
  );
  const spec = SPECS[state.track];
  const snle = (state.shell ?? (state.track === 'gulf' ? 'snle' : 'app')) === 'snle';
  const item = items[state.index];
  // A case set is one short linked run, not a two-part simulation: it never shows a part counter.
  const multiPart = spec.parts.length > 1 && !item?.caseId;
  const part = Math.min(state.part ?? 0, spec.parts.length - 1);
  /* Clamped at zero: a candidate who leaves on a break longer than the whole next section comes back
     to a clock that reads 00:00 and stops there, never a negative number, however long they were
     away. Every use of this value is a comparison, a ceil-to-minutes or the display, and all three
     want the clamped figure. */
  const left = Math.max(0, state.deadline - now);
  const breakLeft = state.breakEndsAt ? state.breakEndsAt - now : spec.breakMinutes * 60000;

  const update = (patch: Partial<ExamState>) => setState((prev) => ({ ...prev, ...patch }));

  useEffect(() => { onPersist(state); }, [state]);
  useEffect(() => { markSeen([state.itemIds[0]]); }, []);

  // Escape opens the way out. The delivery client has no exit control, but a candidate who
  // cannot leave a practice tool is trapped in it, so ours is the wordmark in the bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDialog('exit'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  /** the way out: the attempt stays saved, the app goes back to the mock screen */
  const leave = () => (onLeave ?? onExit)();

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
      deadline: state.deadline,
      limitMs: state.limitMs,
      part: state.part ?? 0,
      blocks: spec.parts.length,
    });
  };

  /* The break screen's own Next is the one deliberate early exit, so it is also the one place that
     records the break as used. The flag is what tells a deliberate skip apart from a resume, and a
     break that ended without setting it leaves that record lying - inert today only because the
     break boundary cannot be crossed twice. */
  const endBreak = () => {
    if (multiPart) {
      const nextPart = Math.min(part + 1, spec.parts.length - 1);
      const mins = spec.parts[nextPart]?.minutes ?? spec.timeLimitMinutes;
      update({ phase: 'exam', part: nextPart, deadline: Date.now() + mins * 60000, limitMs: mins * 60000, breakEndsAt: undefined, breakUsed: true });
    } else {
      update({ phase: 'exam', breakEndsAt: undefined, breakUsed: true });
    }
  };

  /* At zero the exam does not vanish into a results page. The shell says the time is up and what
     that means for the answers, and the result is handed over only when the candidate continues,
     so closing the tab on this screen still resumes on it. */
  useEffect(() => {
    if (left <= 0 && state.phase === 'exam' && !finished.current) setTimeUp(true);
  }, [left, state.phase]);

  /* Time warnings in text, not only a colour change on the clock. Bands shorter than the session
     itself only, so a 90-minute attempt does not open with "30 minutes remaining". */
  const sessionMins = Math.max(1, Math.round(spec.parts[part]?.minutes ?? spec.timeLimitMinutes));
  useEffect(() => {
    if (state.phase !== 'exam') { setAlertBand(0); return; }
    const mins = Math.ceil(left / 60000);
    // smallest band at or above the minutes left, so five minutes left reads "5", not "30"
    setAlertBand([5, 15, 30].filter((b) => b < sessionMins).find((b) => mins <= b) ?? 0);
  }, [left, state.phase, sessionMins]);

  // the break runs its own countdown and hands back to the exam on its own
  useEffect(() => {
    if (state.phase === 'break' && breakLeft <= 0) endBreak();
  }, [breakLeft, state.phase]);

  /* The delivery client will not let a candidate leave an item whose content runs past the
     bottom of the screen until it has been read to the end: the Next control stays inert and
     a "Scroll Down" button appears. Measured on the client, kept here. */
  const measureGate = () => {
    const el = mainRef.current;
    if (!el) return;
    const overflow = el.scrollHeight - el.clientHeight > 6;
    setGateOpen(!overflow || el.scrollTop + el.clientHeight >= el.scrollHeight - 6);
  };

  useEffect(() => {
    const el = mainRef.current;
    if (el) el.scrollTop = 0;
    setGateOpen(true);
    const t = window.setTimeout(measureGate, 60);
    return () => window.clearTimeout(t);
  }, [state.index, item?.id]);

  useEffect(() => {
    window.addEventListener('resize', measureGate);
    return () => window.removeEventListener('resize', measureGate);
  }, []);

  if (!item) return <div className="ex-shell" />;
  // Defence in depth for the SNLE shell: it may only ever show a four-option MCQ.
  if (snle && item.itemType !== 'mcq') {
    return (
      <div className="ex-shell">
        <div className="ex-top"><button className="ex-brand" onClick={() => setDialog('exit')} title="Leave the exam">NurseGulf Practice Exam</button><button className="ex-exit" onClick={() => setDialog('exit')}>Pause and exit</button></div>
        <div className="ex-sub"><span className="ex-chip">Practice</span></div>
        <div className="ex-main"><p>This question type is not part of the SNLE exam.</p></div>
        <div className="ex-foot"><span className="ex-note">Independent practice tool, not the official exam</span></div>
      </div>
    );
  }

  const caseId = item.caseId;
  const caseItems = caseId ? items.filter((i) => i.caseId === caseId) : [];
  const casePos = caseId ? caseItems.findIndex((i) => i.id === item.id) + 1 : 0;
  const answered = items.filter((it) => hasAnswer(state.answers[it.id])).length;
  const last = state.index === items.length - 1;
  const cap = maxSelections(item);

  const setAnswer = (a: Answer) => update({ answers: { ...state.answers, [item.id]: a } });
  const toggleStrike = (i: number) => setStrikes((prev) => {
    const list = prev[item.id] ?? [];
    return { ...prev, [item.id]: list.includes(i) ? list.filter((x) => x !== i) : [...list, i] };
  });

  const breakAt = spec.parts.length > 1 ? spec.parts[0].items : spec.breakAfterItem;

  /* Next never skips: an unanswered item stops it, exactly as the client does. */
  const next = () => {
    if (!hasAnswer(state.answers[item.id])) { setDialog('unanswered'); return; }
    if (!gateOpen) {
      const el = mainRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      return;
    }
    const nextIndex = state.index + 1;
    if (nextIndex >= items.length) { setDialog('end'); return; }
    if (breakAt && !state.breakUsed && nextIndex === breakAt) {
      update({ index: nextIndex, breakUsed: true, phase: 'break', breakEndsAt: Date.now() + spec.breakMinutes * 60000 });
      return;
    }
    update({ index: nextIndex });
  };

  const chrome = (mid: React.ReactNode, foot: React.ReactNode, main: React.ReactNode) => (
    <div className="ex-shell">
      <div className="ex-top">
        <button className="ex-brand" onClick={() => setDialog('exit')} title="Leave the exam">{state.title || 'NurseGulf Practice Exam'}</button>
        <button className="ex-exit" onClick={() => setDialog('exit')}>Pause and exit</button>
      </div>
      <div className="ex-sub">{mid}</div>
      <div className="ex-body">
        <div className="ex-gutter" aria-hidden />
        <div className="ex-main" ref={mainRef} onScroll={measureGate}>{main}</div>
      </div>
      <div className="ex-foot">{foot}</div>
    </div>
  );

  if (state.phase === 'break') {
    return chrome(
      <><span className="ex-chip">Practice</span><div className="ex-sub-right"><span className="ex-count">Scheduled break</span></div></>,
      <span className="ex-note">Independent practice tool, not the official exam</span>,
      <div className="ex-break">
        <h2>Scheduled break</h2>
        <p>
          You have {spec.breakMinutes} minutes.{' '}
          {multiPart
            ? `Part ${part + 2} of ${spec.parts.length} starts on its own when the break ends, with a full ${spec.parts[part + 1]?.minutes ?? 120} minutes.`
            : 'The exam clock does not stop for this break.'}
        </p>
        <p className="ex-break-clock" role="timer" aria-label="Break remaining">{fmt(breakLeft)}</p>
        <button className="ex-btn primary" onClick={endBreak}>End break and continue</button>
      </div>,
    );
  }

  if (timeUp) {
    return (
      <div className="ex-shell">
        <div className="ex-top">
          <button className="ex-brand" onClick={() => setDialog('exit')} title="Leave the exam">{state.title || 'NurseGulf Practice Exam'}</button>
          <button className="ex-exit" onClick={() => setDialog('exit')}>Pause and exit</button>
        </div>
        <div className="ex-sub"><span className="ex-chip">Practice</span></div>
        <div className="ex-body">
          <div className="ex-gutter" aria-hidden />
          <div className="ex-main">
            <div className="ex-timeup">
              <div className="ex-timeup-hd">Time is up</div>
              <div className="ex-timeup-bd">
                <h2>The examination has ended</h2>
                <p>Time ran out before you ended the exam, so the exam ended here. You answered {answered} of {items.length} items; anything you left blank counts as unanswered.</p>
                <p>Your answers are saved and your result is ready.</p>
                <button className="ex-btn primary" onClick={() => finish('timeout')}>See your result <span aria-hidden="true">▶</span></button>
              </div>
            </div>
          </div>
        </div>
        <div className="ex-foot">
          <span className="ex-note">Independent practice tool, not the official exam, not affiliated with the board or its testing vendor</span>
        </div>
        {dialog === 'exit' && (
          <Dialog title="Leave the exam?" onClose={() => setDialog(null)}
            body="Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you."
            note="Exit and abandon instead, and nothing you have answered is scored: the attempt is not saved and cannot be resumed."
            ok={() => leave()} okLabel="Leave and save my place"
            danger={{ label: 'Exit and abandon this attempt', onClick: () => onExit() }}
            cancel={() => setDialog(null)} />
        )}
      </div>
    );
  }

  return (
    <div className="ex-shell">
      <div className="ex-top">
        <button className="ex-brand" onClick={() => setDialog('exit')} title="Leave the exam">{state.title || 'NurseGulf Practice Exam'}</button>
        <button className="ex-exit" onClick={() => setDialog('exit')}>Pause and exit</button>
      </div>
      <div className="ex-sub">
        <button className="ex-calc" onClick={() => setCalc((v) => !v)} aria-pressed={calc}>
          <span aria-hidden="true">▣</span> Calculator
        </button>
        <span className="ex-chip" title="Independent practice tool, not the official exam">Practice</span>
        <div className="ex-sub-right">
          {multiPart && <span>Part {part + 1} of {spec.parts.length}</span>}
          <span className="ex-count">Item: {state.index + 1}</span>
          <span className={'ex-clock' + (left < 300000 ? ' low' : '')} role="timer" aria-label="Time remaining">
            Time Remaining {fmt(left)}
          </span>
        </div>
      </div>

      {alertBand > 0 && (
        <div className="ex-warn" role="status" aria-live="polite">
          <span className="ex-warn-dot" aria-hidden="true" />
          {alertBand} minutes remaining
        </div>
      )}

      <div className="ex-body">
        <div className="ex-gutter" aria-hidden />
        <div className="ex-main" ref={mainRef} onScroll={measureGate}>
          {caseId ? (
            <>
              <span className="ex-case-tag">Screen {casePos} of {caseItems.length}</span>
              <CaseScreen
                bank={bank}
                item={item}
                answer={state.answers[item.id] ?? null}
                onChange={setAnswer}
                struck={strikes[item.id] ?? []}
                onStrike={toggleStrike}
                cap={cap}
                onMax={() => setDialog('max')}
              />
            </>
          ) : (
            <div className="ex-single">
              <ItemView
                item={item}
                answer={state.answers[item.id] ?? null}
                onChange={setAnswer}
                mode="exam"
                struck={strikes[item.id] ?? []}
                onStrike={toggleStrike}
                maxSelections={cap}
                onMaxHit={() => setDialog('max')}
              />
            </div>
          )}
        </div>
      </div>

      <div className="ex-foot">
        <span className="ex-note">
          Independent practice tool, not the official exam, not affiliated with the board or its testing vendor
        </span>
        <div className="ex-foot-right">
          {!gateOpen && <span className="ex-hint">Scroll to the end of the item to continue</span>}
          <button className="ex-btn primary" onClick={next} disabled={!gateOpen}>
            {last ? 'End Exam' : 'Next'} <span aria-hidden="true">▶</span>
          </button>
        </div>
      </div>

      {calc && <Calculator onClose={() => setCalc(false)} />}

      {dialog === 'unanswered' && (
        <Dialog title="Response Required" onClose={() => setDialog(null)}
          body="You cannot continue with this question unanswered. Select the response you think is correct, then choose Next."
          ok={() => setDialog(null)} />
      )}
      {dialog === 'max' && (
        <Dialog title="Maximum Selections" onClose={() => setDialog(null)}
          body={`You have reached the maximum number of selections for this item. Deselect a response before choosing another one.`}
          ok={() => setDialog(null)} />
      )}
      {dialog === 'end' && (
        <Dialog title="End of the examination" onClose={() => setDialog(null)}
          body={`You have answered ${answered} of ${items.length} items. This is the last item, and the examination ends when you continue. You cannot return to an item once you leave it.`}
          ok={() => finish('submitted')} okLabel="End the exam" cancel={() => setDialog(null)} />
      )}
      {dialog === 'exit' && (
        <Dialog title="Leave the exam?" onClose={() => setDialog(null)}
          body="Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you."
          note="Exit and abandon instead, and nothing you have answered is scored: the attempt is not saved and cannot be resumed."
          ok={() => leave()} okLabel="Leave and save my place"
          danger={{ label: 'Exit and abandon this attempt', onClick: () => onExit() }}
          cancel={() => setDialog(null)} />
      )}
    </div>
  );
}

function Dialog({ title, body, note, ok, okLabel, danger, cancel, onClose }: {
  title: string; body: string; note?: string; ok: () => void; okLabel?: string;
  danger?: { label: string; onClick: () => void }; cancel?: () => void; onClose: () => void;
}) {
  return (
    <div className="ex-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ex-dialog">
        <div className="ex-dialog-hd"><span aria-hidden="true">ⓘ</span> {title}</div>
        <div className="ex-dialog-bd">
          <p>{body}</p>
          {note && <p className="ex-dialog-note">{note}</p>}
          <div className="ex-dialog-row">
            {cancel && <button className="ex-btn" onClick={cancel}>Return to the exam</button>}
            {danger && <button className="ex-btn danger" onClick={danger.onClick}>{danger.label}</button>}
            <button className="ex-btn primary" onClick={ok}>{okLabel ?? 'OK'}</button>
          </div>
        </div>
        <button hidden onClick={onClose} aria-hidden="true" tabIndex={-1} />
      </div>
    </div>
  );
}

/** The on-screen calculator: the client floats a four-function panel over the item. */
function Calculator({ onClose }: { onClose: () => void }) {
  const [display, setDisplay] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);

  const digit = (d: string) => {
    setDisplay((cur) => (fresh || cur === '0' ? d : cur + d));
    setFresh(false);
  };
  const point = () => {
    if (fresh) { setDisplay('0.'); setFresh(false); return; }
    setDisplay((cur) => (cur.includes('.') ? cur : cur + '.'));
  };
  const apply = (a: number, b: number, o: string) =>
    o === '+' ? a + b : o === '-' ? a - b : o === '×' ? a * b : o === '÷' ? (b === 0 ? NaN : a / b) : b;
  const operate = (nextOp: string | null) => {
    const cur = Number(display);
    const value = acc !== null && op ? apply(acc, cur, op) : cur;
    const shown = Number.isFinite(value) ? String(Math.round(value * 1e10) / 1e10) : 'Error';
    setDisplay(shown);
    setAcc(nextOp ? Number(shown) : null);
    setOp(nextOp);
    setFresh(true);
  };
  const keys = ['7', '8', '9', '÷', 'C', '4', '5', '6', '×', 'CE', '1', '2', '3', '-', '%', '0', '.', '±', '+', '='];
  const press = (k: string) => {
    if (/^[0-9]$/.test(k)) return digit(k);
    if (k === '.') return point();
    if (k === 'C' || k === 'CE') { setDisplay('0'); setAcc(null); setOp(null); setFresh(true); return; }
    if (k === '±') { setDisplay((cur) => (cur.startsWith('-') ? cur.slice(1) : '-' + cur)); return; }
    if (k === '%') { setDisplay((cur) => String(Number(cur) / 100)); return; }
    if (k === '=') return operate(null);
    return operate(k);
  };

  return (
    <div className="ex-calcpanel" role="dialog" aria-label="Calculator">
      <div className="ex-calcpanel-hd">
        <span>Calculator</span>
        <button onClick={onClose} aria-label="Close the calculator">✕</button>
      </div>
      <div className="ex-calcpanel-bd">
        <div className="ex-calcdisp" aria-live="polite">{display}</div>
        <div className="ex-calcbrand">Practice calculator</div>
        <div className="ex-calcgrid">
          {keys.map((k) => (
            <button key={k} className={/[÷×\-+=%]/.test(k) ? 'op' : ''} onClick={() => press(k)}>{k}</button>
          ))}
        </div>
      </div>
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

function CaseScreen({ bank, item, answer, onChange, struck, onStrike, cap, onMax }: {
  bank: Bank; item: Item; answer: Answer; onChange: (a: Answer) => void;
  struck: number[]; onStrike: (i: number) => void; cap: number; onMax: () => void;
}) {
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
        <ItemView
          item={item}
          answer={answer}
          onChange={onChange}
          mode="exam"
          hideContext
          struck={struck}
          onStrike={onStrike}
          maxSelections={cap}
          onMaxHit={onMax}
        />
        <p className="ex-meta">{meta.short} · {item.topic.replace(/_/g, ' ')}</p>
      </div>
    </div>
  );
}
