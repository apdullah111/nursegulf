import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Answer, Bank, Item, markSeen } from './bank';
import { SPECS } from './taxonomy';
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
  <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9">
    <rect x="4" y="2.5" width="16" height="19" rx="2" />
    <path d="M7.5 6.5h9M7.5 12h.01M12 12h.01M16.5 12h.01M7.5 16.5h.01M12 16.5h.01M16.5 16.5h.01" strokeLinecap="round" />
  </svg>
);

const HelpMark = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M9.4 9.2a2.7 2.7 0 1 1 3.4 2.6c-.6.2-.8.7-.8 1.3v.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="16.9" r="1.2" fill="#fff" />
  </svg>
);

export default function NclexExam({ bank, initial, onPersist, onFinish, onExit }: Props) {
  const items = useMemo(
    () => initial.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean) as Item[],
    [bank, initial.itemIds],
  );

  const [index, setIndex] = useState(initial.index || 0);
  const [answers, setAnswers] = useState<Record<string, Answer>>(initial.answers || {});
  const [noAnswer, setNoAnswer] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [tab, setTab] = useState(0);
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
    });
  };

  if (!item) {
    return (
      <div className="nc"><div className="nc-main nc-empty">This attempt has no items.</div></div>
    );
  }

  const kase = item.caseId ? bank.cases.find((c) => c.id === item.caseId) : null;
  // a full-length attempt counts against the real ceiling; a short practice set counts its own items
  const counterMax = items.length >= SPECS.nclex.minItems ? MAX_ITEMS : items.length;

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

  const next = () => {
    if (!answered(pick)) { setNoAnswer(true); return; }
    if (index + 1 >= items.length) { finish('submitted'); return; }
    setIndex(index + 1);
  };

  // the case study chip: how far into this client's six screens we are
  let caseChip: string | null = null;
  if (item.caseId) {
    const first = items.findIndex((i) => i.caseId === item.caseId);
    const total = items.filter((i) => i.caseId === item.caseId).length;
    caseChip = `Case Study Screen ${index - first + 1} of ${total}`;
  }

  return (
    <div className="nc">
      <div className="nc-title">
        <span className="nc-wordmark">NurseGulf</span>
        <span className="nc-title-text">NCLEX-RN &middot; {CANDIDATE}</span>
      </div>

      <div className="nc-bar">
        <button className="nc-tool" onClick={() => setCalcOpen((v) => !v)} aria-expanded={calcOpen}>
          <Calc /> Calculator
        </button>
        <div className="nc-bar-right">
          <span className="nc-time" aria-label="Time remaining">{clock(left)}</span>
          <button className="nc-tool nc-tool-icon" aria-label="Help"><HelpMark /></button>
          <span className="nc-count" aria-label="Item number">{index + 1} of {counterMax}</span>
        </div>
      </div>

      <div className="nc-body">
        <div className="nc-gutter">{caseChip && <span className="nc-case">{caseChip}</span>}</div>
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
          <p className="nc-stem">{item.stem}</p>
          <ul className={multi ? 'nc-opts multi' : 'nc-opts'} role={multi ? 'group' : 'radiogroup'} aria-label="Answer choices">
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
          </ul>
        </div>
      </div>

      <div className="nc-foot">
        <button className="nc-pause" onClick={onExit}>Pause and exit</button>
        <button className="nc-next" onClick={next}>Next &gt;</button>
      </div>

      {calcOpen && (
        <div className="nc-calc" role="dialog" aria-label="Calculator">
          <div className="nc-calc-hd">Calculator<button className="nc-calc-x" onClick={() => setCalcOpen(false)} aria-label="Close calculator">&times;</button></div>
          <p className="nc-calc-body">A basic calculator is available in the real client. Bring it up here when the item needs one.</p>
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
    </div>
  );
}
