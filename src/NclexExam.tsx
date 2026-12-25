import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Answer, Bank, Item, markSeen } from './bank';
import { SPECS } from './taxonomy';
import { ItemView } from './ItemView';
import type { ExamResult, ExamState } from './Exam';
import './nclex.css';

/**
 * The NCLEX-RN driver, built against the Pearson VUE client as it actually runs
 * (nclex.com/prepare.page -> "NCLEX Candidate Tutorial" -> the Pearson delivery driver).
 *
 * What the real client does, and what this follows:
 *  - one item at a time, linear, and no way back: the test plan says once the candidate
 *    confirms with Next they "will no longer be able to return to a previous item".
 *  - Next is the only navigation, and it refuses to move on from an unanswered item with
 *    the "Response Required" dialog.
 *  - a title bar, a tool bar with the calculator at the far left and the item counter at the
 *    far right, a grey gutter down the left (where the case study chip sits), and a Next
 *    button at the bottom right.
 *  - no navigator, no progress bar, no Finish Section, no Previous. Those belong to the SNLE
 *    (Prometric) driver and must never appear here.
 *
 * Branding: geometry, colours and behaviour match the capture; every mark is ours. No NCSBN
 * or Pearson VUE wordmark is reproduced.
 */

type Props = {
  bank: Bank;
  initial: ExamState;
  onPersist: (state: ExamState) => void;
  onFinish: (result: ExamResult) => void;
  onExit: () => void;
  /** leaving keeps the attempt: App stores it paused and the mock screen offers it back */
  onLeave?: () => void;
};

const CANDIDATE = 'Practice candidate';
const MAX_ITEMS = SPECS.nclex.maxItems;

const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};

const answered = (a: Answer | undefined) => {
  if (a === null || a === undefined) return false;
  if (Array.isArray(a)) return a.some((x) => x >= 0);
  return a >= 0;
};

const Calc = () => (
  <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <rect x="1" y="1" width="12" height="16" rx="2" />
    <path d="M2.6 6.6h8.8" />
  </svg>
);

/* the capture's item counter glyph: a rounded slot with a bar inside, a short line above and below */
const CounterMark = () => (
  <svg width="20" height="15" viewBox="0 0 20 15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M5.2 1.6h9.6" />
    <rect x="1" y="4.4" width="18" height="6.4" rx="3.2" />
    <path d="M3.8 7.6h7" />
    <path d="M5.2 13.4h9.6" />
  </svg>
);

/* solid arrow to match the capture's Next glyph */
const NextArrow = () => (
  <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true" fill="currentColor">
    <path d="M0 7h5.4V.8L14 9l-8.6 8.2V11H0z" />
  </svg>
);

const HelpMark = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M9.4 9.2a2.7 2.7 0 1 1 3.4 2.6c-.6.2-.8.7-.8 1.3v.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="16.9" r="1.2" fill="#fff" />
  </svg>
);

export default function NclexExam({ bank, initial, onPersist, onFinish, onExit, onLeave }: Props) {
  const items = useMemo(
    () => initial.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean) as Item[],
    [bank, initial.itemIds],
  );

  const [index, setIndex] = useState(initial.index || 0);
  const [answers, setAnswers] = useState<Record<string, Answer>>(initial.answers || {});
  const [noAnswer, setNoAnswer] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // Escape opens the way out, the one key the general shell binds. Answering and Next are native
  // buttons, so Tab and Enter already work here; this was the only key with no equivalent.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLeaveOpen(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [calcOpen, setCalcOpen] = useState(false);
  const [tab, setTab] = useState(0);
  // the calculator in the real client is a plain four-function one; it has to actually work
  const [disp, setDisp] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const [left, setLeft] = useState(() => Math.max(0, initial.deadline - Date.now()));
  const deadline = useRef(initial.deadline);

  const item = items[index];

  useEffect(() => { if (item) markSeen([item.id]); }, [item?.id]);

  // persist every move so a reload resumes where the candidate was
  useEffect(() => {
    onPersist({ ...initial, index, answers, deadline: deadline.current, phase: 'exam', part: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, answers]);

  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, deadline.current - Date.now());
      setLeft(ms);
      if (ms === 0) finish('timeout');
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = (reason: 'submitted' | 'timeout') => {
    onFinish({
      track: initial.track,
      title: initial.title,
      itemIds: initial.itemIds,
      answers,
      startedAt: initial.startedAt,
      finishedAt: Date.now(),
      reason,
      deadline: deadline.current,
      /* the clock this shell was given: one block, set once when the attempt started */
      limitMs: initial.limitMs ?? (initial.deadline - initial.startedAt),
    });
  };

  if (!item) {
    return (
      <div className="nc"><div className="nc-main nc-empty">This attempt has no items.</div></div>
    );
  }

  const kase = item.caseId ? bank.cases.find((c) => c.id === item.caseId) : null;
  /* Counter rule, and it must not be flattened later:
       - a standalone practice set counts its own items ("2 of 6");
       - a case set drawn INSIDE a full-length attempt counts the attempt ("37 of 150"), because the
         real client's top-right counter is the candidate's position in the whole exam, while the
         gutter chip carries "Case Study Screen n of 6".
     The test below is what implements that: at or above the exam minimum length the attempt is an
     exam and counts against the ceiling; anything shorter is a set and counts itself. */
  const counterMax = items.length >= SPECS.nclex.minItems ? MAX_ITEMS : items.length;

  /* Which item types get the shell's own numbered-choice list, and which get the shared item
     presentation. The capture shows a four-option single-answer item and a multiple-response
     item, so those two keep the measured markup above. Cloze, highlight, matrix and bowtie are
     real NCLEX item types that the capture does not show; for those we reuse ItemView, the same
     presentation the rest of the product uses, so a candidate meets one interaction model
     rather than a second, thinner one invented for this driver. Answer encoding is shared
     (bank.ts), so scoring and review read these items the same way everywhere. */
  const listItem = item.itemType === 'mcq' || item.itemType === 'case_study' || item.itemType === 'sata';

  const pick = answers[item.id] ?? null;
  // the bank marks multiple-response items either by item type or by more than one correct index
  const multi = item.itemType === 'sata' || (item.correctIndices?.length || 0) > 1;

  const choose = (n: number) => {
    if (multi) {
      const cur = Array.isArray(pick) ? [...pick] : [];
      const at = cur.indexOf(n);
      if (at >= 0) cur.splice(at, 1); else cur.push(n);
      setAnswers((a) => ({ ...a, [item.id]: cur }));
    } else {
      setAnswers((a) => ({ ...a, [item.id]: n }));
    }
  };

  const num = (v: number) => String(Number(v.toFixed(8)));
  const digit = (d: string) => {
    setDisp(fresh ? (d === '.' ? '0.' : d) : d === '.' && disp.includes('.') ? disp : disp === '0' && d !== '.' ? d : disp + d);
    setFresh(false);
  };
  const compute = (a: number, b: number, o: string) =>
    o === '+' ? a + b : o === '-' ? a - b : o === '\u00D7' ? a * b : b === 0 ? NaN : a / b;
  const chooseOp = (o: string) => {
    const v = parseFloat(disp);
    if (acc !== null && op && !fresh) {
      const r = compute(acc, v, op);
      setAcc(Number.isFinite(r) ? r : null);
      setDisp(Number.isFinite(r) ? num(r) : 'Error');
    } else setAcc(v);
    setOp(o);
    setFresh(true);
  };
  const equals = () => {
    if (acc === null || !op) return;
    const r = compute(acc, parseFloat(disp), op);
    setDisp(Number.isFinite(r) ? num(r) : 'Error');
    setAcc(null);
    setOp(null);
    setFresh(true);
  };
  const clearAll = () => { setDisp('0'); setAcc(null); setOp(null); setFresh(true); };
  const backspace = () => { if (!fresh) setDisp(disp.length > 1 ? disp.slice(0, -1) : '0'); };

  const next = () => {
    if (!answered(pick)) { setNoAnswer(true); return; }
    if (index + 1 >= items.length) { finish('submitted'); return; }
    setIndex(index + 1);
  };

  // the case study chip: how far into this client's six screens we are
  let caseChip: string | null = null;
  /* what the 56px column can hold; caseChip stays for the accessibility tree */
  let caseShort: string | null = null;
  if (item.caseId) {
    const first = items.findIndex((i) => i.caseId === item.caseId);
    const total = items.filter((i) => i.caseId === item.caseId).length;
    caseChip = `Case Study Screen ${index - first + 1} of ${total}`;
    caseShort = `${index - first + 1} of ${total}`;
  }

  return (
    <div className="nc">
      <div className="nc-title">
        <span className="nc-wordmark">NurseGulf</span>
        <span className="nc-title-text">NCLEX-RN &middot; {CANDIDATE}</span>
        <span className="nc-count" aria-label="Item number"><CounterMark />{index + 1} of {counterMax}</span>
      </div>

      <div className="nc-bar">
        <button className="nc-tool" onClick={() => setCalcOpen((v) => !v)} aria-expanded={calcOpen}>
          <Calc /> Calculator
        </button>
        <div className="nc-bar-right">
          <span className="nc-time" aria-label="Time remaining">{clock(left)}</span>
          <button className="nc-tool nc-tool-icon" aria-label="Help"><HelpMark /></button>
        </div>
      </div>

      <div className="nc-body">
        <div className="nc-gutter">{caseChip && (
          <span className="nc-case">
            <span aria-hidden="true">{caseShort}</span>
            <span className="nc-sr">{caseChip}</span>
          </span>
        )}</div>
        <div className="nc-main">
          {kase && (
            <div className="nc-case-hd">
              <h2 className="nc-case-title">{kase.title}</h2>
              {kase.exhibits.length > 0 && (
                <div className="nc-tabs" role="tablist" aria-label="Exhibits">
                  {kase.exhibits.map((ex, i) => (
                    <button
                      key={i}
                      role="tab"
                      aria-selected={i === tab}
                      className={'nc-tab' + (i === tab ? ' on' : '')}
                      onClick={() => setTab(i)}
                    >{ex.label}</button>
                  ))}
                </div>
              )}
              {kase.exhibits[tab] && <div className="nc-exhibit">{kase.exhibits[tab].body}</div>}
            </div>
          )}
          {!listItem && (
            <div className="nc-gen">
              <ItemView
                item={item}
                answer={pick}
                onChange={(a) => setAnswers((prev) => ({ ...prev, [item.id]: a }))}
                mode="exam"
              />
            </div>
          )}
          {listItem && <p className="nc-stem">{item.stem}</p>}
          {listItem && <ul className={multi ? 'nc-opts multi' : 'nc-opts'} role={multi ? 'group' : 'radiogroup'} aria-label="Answer choices">
            {item.options.map((opt, n) => {
              const on = multi ? Array.isArray(pick) && pick.includes(n) : pick === n;
              return (
                <li key={n}>
                  <button
                    className={'nc-opt' + (on ? ' on' : '')}
                    role={multi ? 'checkbox' : 'radio'}
                    aria-checked={on}
                    onClick={() => choose(n)}
                  >
                    <span className="nc-mark" aria-hidden="true" />
                    <span className="nc-num">{n + 1}.</span>
                    <span className="nc-text">{opt}</span>
                  </button>
                </li>
              );
            })}
          </ul>}
        </div>
      </div>

      <div className="nc-foot">
        <button className="nc-pause" onClick={() => setLeaveOpen(true)}>Pause and exit</button>
        <button className="nc-next" onClick={next}>Next<NextArrow /></button>
      </div>

      {calcOpen && (
        <div className="nc-calc" role="dialog" aria-label="Calculator">
          <div className="nc-calc-hd">Calculator<button className="nc-calc-x" onClick={() => setCalcOpen(false)} aria-label="Close calculator">&times;</button></div>
          <output className="nc-calc-disp" aria-live="polite">{disp}</output>
          <div className="nc-calc-keys">
            {[
              ['C', '\u232B', '\u00F7', '\u00D7'],
              ['7', '8', '9', '\u2212'],
              ['4', '5', '6', '+'],
              ['1', '2', '3', '='],
              ['0', '.'],
            ].map((row, r) => (
              <div className="nc-calc-row" key={r}>
                {row.map((k) => {
                  const cls = k === '=' ? 'nc-calc-k eq' : k === 'C' || k === '\u232B' || '\u00F7\u00D7\u2212+'.includes(k) ? 'nc-calc-k fn' : 'nc-calc-k';
                  const act = k === 'C' ? clearAll
                    : k === '\u232B' ? backspace
                    : k === '=' ? equals
                    : '\u00F7\u00D7\u2212+'.includes(k) ? () => chooseOp(k === '\u2212' ? '-' : k === '\u00D7' ? '\u00D7' : k === '\u00F7' ? '\u00F7' : '+')
                    : () => digit(k);
                  return <button key={k} className={cls} onClick={act}>{k}</button>;
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {noAnswer && (
        <div className="nc-overlay" role="dialog" aria-modal="true" aria-labelledby="nc-ra">
          <div className="nc-dlg">
            <div className="nc-dlg-hd" id="nc-ra">Response Required</div>
            <div className="nc-dlg-bd">
              <p><span className="nc-umbrella" aria-hidden="true">&#9730;</span> You cannot continue with this question unanswered.</p>
              <button className="nc-dlg-ok" onClick={() => setNoAnswer(false)}>OK</button>
            </div>
          </div>
        </div>
      )}

      {leaveOpen && (
        <div className="nc-overlay" role="dialog" aria-modal="true" aria-labelledby="nc-leave">
          <div className="nc-dlg">
            <div className="nc-dlg-hd" id="nc-leave">Leave the exam?</div>
            <div className="nc-dlg-bd">
              <p>Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you, with the time you had left on the clock.</p>
              <p className="nc-dlg-note">Exit and abandon instead, and nothing you have answered is scored: the attempt is not saved and cannot be resumed.</p>
              <div className="nc-dlg-row">
                <button className="nc-dlg-btn" onClick={() => setLeaveOpen(false)}>Return to the exam</button>
                <button className="nc-dlg-btn danger" onClick={() => { setLeaveOpen(false); onExit(); }}>Exit and abandon this attempt</button>
                <button className="nc-dlg-btn primary" onClick={() => { setLeaveOpen(false); (onLeave ?? onExit)(); }}>Leave and save my place</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
