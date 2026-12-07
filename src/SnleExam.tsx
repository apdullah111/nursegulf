import React, { useEffect, useMemo, useRef, useState } from 'react';
import './snle.css';
import { Answer, Bank, Item, markSeen } from './bank';
import { SPECS } from './taxonomy';
import { ItemView } from './ItemView';
import type { ExamResult, ExamState } from './Exam';

type Props = {
  bank: Bank;
  initial: ExamState;
  onPersist: (state: ExamState) => void;
  onFinish: (result: ExamResult) => void;
  onExit: () => void;
  /** leave the exam and keep the attempt saved, so the mock screen can offer it back */
  onLeave?: () => void;
};

const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');
const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

const answeredYes = (a: Answer | undefined) => {
  if (a === null || a === undefined) return false;
  return Array.isArray(a) ? a.some((x) => x >= 0) : true;
};

const TEST_NAME = 'Saudi Nursing Licensure Examination Simulation';
const CANDIDATE = 'Practice Candidate';

/**
 * The SNLE shell.
 * Measured from Prometric's own exam software tutorial (prometric.com/files/USPTO/htmldemo/
 * tutpg1.htm through tutpg14.htm), which is the delivery software SCFHS runs the SNLE on:
 *   top bar     #006699, "Page N of M" left, candidate and exam name centred, "Time Remaining"
 *               right, all serif
 *   item area   a 2px black bordered box inset from the bar
 *   bottom bar  #006699 with PREVIOUS (left), NEXT (centre), END (right), white uppercase labels
 *   mark        MARK in blue; once marked the same control reads MARKED in red (#EC0C43)
 *   review      a table of Questions / Marked / Incomplete / Complete with a symbol key and
 *               REVIEW ALL, REVIEW MARKED, REVIEW INCOMPLETE, END SECTION
 *   strike-out  right-clicking an option rules it out
 *   scroll gate the item cannot be left until its content has been scrolled to the end
 * The branding in the bars is ours; no SCFHS or Prometric wordmark is reproduced.
 */
export function SnleExam({ bank, initial, onPersist, onFinish, onExit, onLeave }: Props) {
  const spec = SPECS.gulf;
  const items = useMemo(
    () => initial.itemIds.map((id) => bank.items.find((i) => i.id === id)).filter(Boolean) as Item[],
    [initial.itemIds, bank],
  );
  const total = items.length;
  const half = total > 1 ? Math.ceil(total / 2) : total;
  const twoBlocks = total > half;

  const [state, setState] = useState<ExamState>(initial);
  const [now, setNow] = useState(Date.now());
  const [intro, setIntro] = useState(() => Object.keys(initial.answers).length === 0 && (initial.part ?? 0) === 0 && initial.phase === 'exam' && initial.deadline - Date.now() > 115 * 60000);
  const [review, setReview] = useState(false);
  const [filter, setFilter] = useState<'all' | 'marked' | 'incomplete'>('all');
  const [dialog, setDialog] = useState<null | 'sec1' | 'sec2' | 'test1' | 'test2' | 'exit'>(null);
  const [ended, setEnded] = useState<ExamResult | null>(null);
  const [strikes, setStrikes] = useState<Record<string, number[]>>({});
  const [gateOpen, setGateOpen] = useState(true);
  const [alertBand, setAlertBand] = useState(0);
  const [sectionMins, setSectionMins] = useState(() => Math.max(1, Math.round((initial.deadline - Date.now()) / 60000)));
  const contentRef = useRef<HTMLDivElement | null>(null);

  const block = Math.min(state.part ?? 0, twoBlocks ? 1 : 0);
  const blockStart = block === 0 ? 0 : half;
  const blockItems = block === 0 ? items.slice(0, half) : items.slice(half);
  const localIndex = Math.max(0, Math.min(blockItems.length - 1, state.index - blockStart));
  const item = blockItems[localIndex];
  const left = state.deadline - now;
  const breakLeft = state.breakEndsAt ? state.breakEndsAt - now : 0;

  const update = (patch: Partial<ExamState>) => setState((prev) => ({ ...prev, ...patch }));

  useEffect(() => { onPersist(state); }, [state]);
  useEffect(() => { markSeen([state.itemIds[0]]); }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  // Escape opens the way out; the wordmark in the bar is the visible one
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDialog('exit'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    setSectionMins(Math.max(1, Math.round((state.deadline - Date.now()) / 60000)));
  }, [block, state.phase]);

  // time warnings, only for bands shorter than the section itself
  useEffect(() => {
    if (state.phase !== 'exam' || intro || ended) return;
    const mins = Math.ceil(left / 60000);
    // smallest band at or above the minutes left: ascending order, or five minutes left reads "30"
    const band = [5, 15, 30].filter((b) => b < sectionMins).find((b) => mins <= b) ?? 0;
    if (band !== alertBand) setAlertBand(band);
  }, [left, state.phase, intro, ended, sectionMins]);

  // time up in block one opens the break; time up in block two ends the test
  useEffect(() => {
    if (ended || intro || state.phase !== 'exam') return;
    if (left > 0) return;
    if (block === 0 && twoBlocks) startBreak();
    else finishNow('timeout');
  }, [left, state.phase, intro, ended]);

  // the break pool runs down on its own; block two starts when it empties
  useEffect(() => {
    if (ended || state.phase !== 'break') return;
    const endsAt = state.breakEndsAt ?? 0;
    if (Date.now() < endsAt) return;
    update({ phase: 'exam', part: 1, index: half, deadline: endsAt + spec.parts[1].minutes * 60000 });
  }, [now, state.phase, ended]);

  // the item cannot be left until its content has been read to the end
  const measureGate = () => {
    const el = contentRef.current;
    if (!el) return;
    const overflow = el.scrollHeight - el.clientHeight > 6;
    setGateOpen(!overflow || el.scrollTop + el.clientHeight >= el.scrollHeight - 6);
  };
  useEffect(() => {
    const el = contentRef.current;
    if (el) el.scrollTop = 0;
    setGateOpen(true);
    const t = window.setTimeout(measureGate, 60);
    return () => window.clearTimeout(t);
  }, [state.index, item?.id, review]);

  const startTest = () => {
    setIntro(false);
    update({ phase: 'exam', part: 0, index: 0, deadline: Date.now() + spec.parts[0].minutes * 60000 });
  };
  function startBreak() {
    update({ phase: 'break', part: 0, index: Math.max(0, half - 1), breakEndsAt: Date.now() + spec.breakMinutes * 60000 });
  }
  function finishNow(reason: 'submitted' | 'timeout') {
    if (ended) return;
    const result: ExamResult = {
      track: state.track,
      title: state.title,
      itemIds: state.itemIds,
      answers: state.answers,
      startedAt: state.startedAt,
      finishedAt: Date.now(),
      reason,
    };
    setEnded(result);
    onPersist(state);
  }

  const leave = () => (onLeave ?? onExit)();
  const setAnswer = (a: Answer) => { if (item) update({ answers: { ...state.answers, [item.id]: a } }); };
  const goTo = (local: number) => { update({ index: blockStart + local }); };
  const back = () => { if (localIndex > 0) goTo(localIndex - 1); };
  const next = () => {
    if (localIndex < blockItems.length - 1) { goTo(localIndex + 1); return; }
    // the last question of a block leads to the review listing, which is where the block ends
    setFilter('all');
    setReview(true);
  };
  const mark = () => { if (item) update({ flags: { ...state.flags, [item.id]: !state.flags[item.id] } }); };
  const toggleStrike = (i: number) => setStrikes((prev) => {
    if (!item) return prev;
    const list = prev[item.id] ?? [];
    return { ...prev, [item.id]: list.includes(i) ? list.filter((x) => x !== i) : [...list, i] };
  });

  const answeredInBlock = blockItems.filter((it) => answeredYes(state.answers[it.id])).length;
  const markedInBlock = blockItems.filter((it) => state.flags[it.id]).length;

  /* ---------- chrome ---------- */
  const bar = (mid: string) => (
    <div className="sn-top">
      <span className="sn-top-l">Page {localIndex + 1} of {blockItems.length}</span>
      <span className="sn-top-c"><b><button className="sn-wordmark" onClick={() => setDialog('exit')} title="Leave the exam">NurseGulf Practice</button></b><span>{mid}</span></span>
      <span className="sn-top-r">
        {alertBand > 0 && <b className="sn-warn">{alertBand} minutes remaining</b>}
        Time Remaining {hms(left)}
      </span>
    </div>
  );

  const navBar = (opts: { previous?: boolean; next?: boolean; nextLabel?: string; endLabel?: string; onNext?: () => void; onEnd?: () => void; disabledNext?: boolean }) => (
    <div className="sn-nav">
      <button className="sn-navbtn" onClick={back} disabled={!opts.previous || localIndex === 0}>PREVIOUS</button>
      <button className="sn-navbtn" onClick={opts.onNext ?? next} disabled={opts.disabledNext ?? (!opts.next || localIndex >= blockItems.length - 1)}>
        {opts.nextLabel ?? 'NEXT'}
      </button>
      <button className="sn-navbtn" onClick={opts.onEnd ?? (() => setDialog(block === 0 && twoBlocks ? 'sec1' : 'test1'))}>
        {opts.endLabel ?? 'END'}
      </button>
    </div>
  );

  const frame = (mid: string, body: React.ReactNode, nav: React.ReactNode) => (
    <div className="sn">
      {bar(mid)}
      <div className="sn-body">
        <div className="sn-box" ref={contentRef} onScroll={measureGate}>{body}</div>
      </div>
      {nav}
    </div>
  );

  /* ---------- ended ---------- */
  if (ended) {
    return (
      <div className="sn">
        <div className="sn-top">
          <span className="sn-top-l">Page 1 of 1</span>
          <span className="sn-top-c"><b><button className="sn-wordmark" onClick={() => setDialog('exit')} title="Leave the exam">NurseGulf Practice</button></b><span>{TEST_NAME}</span></span>
          <span className="sn-top-r">Time Remaining 0:00:00</span>
        </div>
        <div className="sn-body">
          <div className="sn-box">
            <div className="sn-end">
              <h1>Your answers have been submitted</h1>
              <p>The examination is over. Your score and the review of every item are on the results screen.</p>
              <button className="sn-navbtn wide" onClick={() => onFinish(ended)}>EXIT TEST</button>
            </div>
          </div>
        </div>
        <div className="sn-nav" />
      </div>
    );
  }

  /* ---------- break ---------- */
  if (state.phase === 'break') {
    return (
      <div className="sn">
        <div className="sn-top">
          <span className="sn-top-l">Scheduled break</span>
          <span className="sn-top-c"><b><button className="sn-wordmark" onClick={() => setDialog('exit')} title="Leave the exam">NurseGulf Practice</button></b><span>{TEST_NAME}</span></span>
          <span className="sn-top-r">Time Remaining {hms(breakLeft)}</span>
        </div>
        <div className="sn-body">
          <div className="sn-box">
            <div className="sn-end">
              <h1>Scheduled Break</h1>
              <p><b>STOP.</b> This is a scheduled break of {spec.breakMinutes} minutes. You may leave your seat. Do not talk about the examination.</p>
              <p>Block 2 of 2 starts on its own when the break ends, with a full {spec.parts[1]?.minutes ?? 120} minutes.</p>
              <p className="sn-big">{hms(breakLeft)}</p>
              <button className="sn-navbtn wide" onClick={() => update({ phase: 'exam', part: 1, index: half, deadline: Date.now() + spec.parts[1].minutes * 60000 })}>
                CONTINUE TO BLOCK 2
              </button>
            </div>
          </div>
        </div>
        <div className="sn-nav" />
      </div>
    );
  }

  /* ---------- tutorial / introduction ---------- */
  if (intro) {
    return (
      <div className="sn">
        <div className="sn-top">
          <span className="sn-top-l">Tutorial</span>
          <span className="sn-top-c"><b><button className="sn-wordmark" onClick={() => setDialog('exit')} title="Leave the exam">NurseGulf Practice</button></b><span>{TEST_NAME}</span></span>
          <span className="sn-top-r">Time Remaining {hms(left)}</span>
        </div>
        <div className="sn-body">
          <div className="sn-box">
            <div className="sn-intro">
              <h1>Welcome to the {TEST_NAME}</h1>
              <p className="sn-lead">
                This is a practice simulation of the Saudi Nursing Licensure Examination. It is an independent
                study tool. It is not the official examination, it is not delivered by the Saudi Commission for
                Health Specialties or by its testing vendor, and it carries no affiliation with either.
              </p>
              <h2>Examination overview</h2>
              <table className="sn-table">
                <tbody>
                  <tr><th>Questions</th><td>{total} four-option multiple-choice items, one best answer each</td></tr>
                  <tr><th>Blocks</th><td>{twoBlocks ? '2 blocks, ' + half + ' questions each' : '1 block of ' + total + ' questions'}</td></tr>
                  <tr><th>Time</th><td>{twoBlocks ? `${spec.parts[0].minutes} minutes per block, plus a ${spec.breakMinutes}-minute break between them` : `${spec.timeLimitMinutes} minutes`}</td></tr>
                  <tr><th>Navigation</th><td>PREVIOUS and NEXT move between questions. MARK flags a question for the review screen. END leaves the block.</td></tr>
                  <tr><th>Review</th><td>At the end of a block the review screen lists every question as marked, incomplete or complete.</td></tr>
                </tbody>
              </table>
              <h2>Before you begin</h2>
              <ul className="sn-list">
                <li>Right-click an option to strike it out if you want to rule it out.</li>
                <li>Long items must be scrolled to the end before NEXT becomes active.</li>
                <li>If time runs out in a block, the next block starts when you have taken your break.</li>
              </ul>
              <button className="sn-navbtn wide" onClick={startTest}>START THE TEST</button>
            </div>
          </div>
        </div>
        <div className="sn-nav" />
      </div>
    );
  }

  if (!item) return <div className="sn" />;
  if (item.itemType !== 'mcq') {
    return frame('', <p className="sn-lead">This question type is not part of the SNLE exam.</p>, <div className="sn-nav" />);
  }

  /* The confirm belongs to the shell, not to the item screen: END SECTION lives on the review
     listing, so the dialog has to be renderable from there too. */
  const confirmDialog = dialog && (
      <div className="sn-overlay" role="dialog" aria-modal="true">
        <div className="sn-dialog">
          <div className="sn-dialog-hd">
            {dialog === 'exit' ? 'Leave the exam?' : dialog === 'test1' || dialog === 'test2' ? 'End the test' : 'End the section'}
          </div>
          <div className="sn-dialog-bd">
            <p>
              {dialog === 'exit'
                ? 'Your progress is saved and you can resume from where you stopped. The mock exam screen will offer this attempt back to you.'
                : dialog === 'test1' || dialog === 'test2'
                  ? `You have answered ${answeredInBlock} of ${blockItems.length} questions in this block and marked ${markedInBlock}. Ending the test now submits your answers and you cannot return.`
                  : `You have answered ${answeredInBlock} of ${blockItems.length} questions in this block. Ending the section takes you to ${twoBlocks && block === 0 ? 'your scheduled break' : 'the end of the test'}, and you cannot return to this block.`}
            </p>
            <div className="sn-dialog-row">
              <button className="sn-navbtn" onClick={() => setDialog(null)}>STAY</button>
              <button className="sn-navbtn" onClick={() => {
                const d = dialog;
                setDialog(null);
                if (d === 'exit') return leave();
                if (d === 'sec1' || d === 'sec2') {
                  if (block === 0 && twoBlocks) return startBreak();
                  return finishNow('submitted');
                }
                finishNow('submitted');
              }}>{dialog === 'exit' ? 'LEAVE THE EXAM' : 'YES'}</button>
            </div>
          </div>
        </div>
      </div>
  );

  /* ---------- review screen ---------- */
  if (review) {
    const rows = blockItems
      .map((it, i) => ({ it, i }))
      .filter(({ it }) => {
        const done = answeredYes(state.answers[it.id]);
        const marked = !!state.flags[it.id];
        if (filter === 'marked') return marked;
        if (filter === 'incomplete') return !done;
        return true;
      });
    // the confirm has to reach the DOM from the review listing: END SECTION lives here
    return (<>{frame('Reviewing items', (
      <div className="sn-review">
        <h1>Reviewing items</h1>
        <table className="sn-rtable">
          <thead>
            <tr><th>Questions</th><th>Marked</th><th>Incomplete</th><th>Complete</th></tr>
          </thead>
          <tbody>
            {rows.map(({ it, i }) => {
              const done = answeredYes(state.answers[it.id]);
              const marked = !!state.flags[it.id];
              return (
                <tr key={it.id} onClick={() => { goTo(i); setReview(false); }} className="sn-rrow">
                  <td>Question {i + 1}</td>
                  <td>{marked ? 'Yes' : ''}</td>
                  <td>{done ? '' : 'Yes'}</td>
                  <td>{done ? 'Yes' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="sn-key">
          <span className="sn-sq marked" /> Marked question
          <span className="sn-sq complete" /> Completed question
          <span className="sn-sq incomplete" /> Incomplete question
        </p>
        <p>At the end of each section of the examination, you will see a scrollable listing of all the question numbers. This list displays each question number and indicates if the question has been marked for review, completed or skipped.</p>
        <div className="sn-rbtns">
          <button className="sn-navbtn" onClick={() => setFilter('all')}>REVIEW ALL</button>
          <button className="sn-navbtn" onClick={() => setFilter('marked')}>REVIEW MARKED</button>
          <button className="sn-navbtn" onClick={() => setFilter('incomplete')}>REVIEW INCOMPLETE</button>
          <button className="sn-navbtn" onClick={() => setDialog(block === 0 && twoBlocks ? 'sec1' : 'test1')}>END SECTION</button>
        </div>
        <button className="sn-backlink" onClick={() => setReview(false)}>Return to the question</button>
      </div>
    ), <div className="sn-nav" />)}{confirmDialog}</>);
  }

  /* ---------- item ---------- */
  const marked = !!state.flags[item.id];
  return (
    <div className="sn">
      <div className="sn-top">
        <span className="sn-top-l">Page {localIndex + 1} of {blockItems.length}</span>
        <span className="sn-top-c"><b><button className="sn-wordmark" onClick={() => setDialog('exit')} title="Leave the exam">NurseGulf Practice</button></b><span>{TEST_NAME}</span></span>
        <span className="sn-top-r">
          {alertBand > 0 && <b className="sn-warn">{alertBand} minutes remaining</b>}
          Time Remaining {hms(left)}
        </span>
      </div>
      <div className="sn-body">
        <div className="sn-box" ref={contentRef} onScroll={measureGate}>
          <div className="sn-item">
            <h2 className="sn-qhead">Question {localIndex + 1}</h2>
            <ItemView
              item={item}
              answer={state.answers[item.id] ?? null}
              onChange={setAnswer}
              mode="exam"
              letters
              struck={strikes[item.id] ?? []}
              onStrike={toggleStrike}
            />
            <div className="sn-markrow">
              <button className={'sn-markbtn' + (marked ? ' on' : '')} onClick={mark}>
                {marked ? 'MARKED' : 'MARK'}
              </button>
              <span className="sn-markhint">Marked questions are listed on the review screen.</span>
            </div>
          </div>
        </div>
      </div>
      <div className="sn-nav">
        <button className="sn-navbtn" onClick={back} disabled={localIndex === 0}>PREVIOUS</button>
        <button className="sn-navbtn" onClick={next} disabled={!gateOpen}>
          {localIndex >= blockItems.length - 1 ? 'END OF BLOCK' : 'NEXT'}
        </button>
        <button className="sn-navbtn" onClick={() => { setFilter('all'); setReview(true); }}>END</button>
      </div>
      {!gateOpen && (
        <div className="sn-scrollhint">
          <button className="sn-navbtn" onClick={() => { const el = contentRef.current; if (el) el.scrollTop = el.scrollHeight; }}>SCROLL DOWN</button>
          <span>Read the rest of the item before you continue.</span>
        </div>
      )}

      {confirmDialog}

    </div>
  );
}
