import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Answer, Bank, Item, markSeen } from './bank';
import { SPECS } from './taxonomy';
import type { ExamResult, ExamState } from './Exam';
import './snle.css';

type Props = {
  bank: Bank;
  initial: ExamState;
  onPersist: (state: ExamState) => void;
  onFinish: (result: ExamResult) => void;
  onExit: () => void;
};

const TEST_NAME = 'Saudi Nursing Licensure Examination (SNLE)';
const CANDIDATE = 'Practice candidate';

const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');
/** hh:mm:ss, the driver's clock format */
const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

const answeredYes = (a: Answer | undefined) => {
  if (a === null || a === undefined) return false;
  if (Array.isArray(a)) return a.some((x) => x >= 0);
  return a >= 0;
};

/* ---------- glyphs, all plain white marks like the driver ---------- */

const Clock = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="9.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 6.6v5.9l3.6 2.3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const Gear = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm0 5.6a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6Z" />
    <path d="m20.4 13.6 1.2-.7-1.6-2.8-1.3.5a6.6 6.6 0 0 0-1.4-.8l-.2-1.4h-3.2l-.2 1.4c-.5.2-1 .5-1.4.8l-1.3-.5L9.4 13l1.2.7a6.8 6.8 0 0 0 0 1.6l-1.2.7 1.6 2.8 1.3-.5c.4.3.9.6 1.4.8l.2 1.4h3.2l.2-1.4c.5-.2 1-.5 1.4-.8l1.3.5 1.6-2.8-1.2-.7a6.8 6.8 0 0 0 0-1.6Z" opacity=".0" />
    <path d="M19.9 10.3 21 9.7l-1.7-3-1.2.6a7 7 0 0 0-1.2-.7l-.2-1.3h-3.4l-.2 1.3c-.4.2-.8.4-1.2.7l-1.2-.6-1.7 3 1.1.6a7 7 0 0 0 0 1.4l-1.1.6 1.7 3 1.2-.6c.4.3.8.5 1.2.7l.2 1.3h3.4l.2-1.3c.4-.2.8-.4 1.2-.7l1.2.6 1.7-3-1.1-.6a7 7 0 0 0 0-1.4ZM15 15.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4Z" />
  </svg>
);

const Grid = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
      <rect key={`${r}-${c}`} x={2 + c * 7.4} y={2 + r * 7.4} width="5.4" height="5.4" rx="1" />
    )))}
  </svg>
);

const Help = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M9.4 9.2a2.7 2.7 0 1 1 3.4 2.6c-.6.2-.8.7-.8 1.3v.5" fill="none" stroke="#4D4C4D" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="12" cy="16.8" r="1.15" fill="#4D4C4D" />
  </svg>
);

const FlagGlyph = ({ s = 10 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 12 14" aria-hidden="true" fill="currentColor">
    <path d="M2 0h1.4v14H2z" />
    <path d="M3.4 1h7.2L8.9 4.2l1.7 3.2H3.4z" />
  </svg>
);

const Chevron = ({ dir = 'right', s = 11 }: { dir?: 'left' | 'right' | 'down'; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    {dir === 'right' && <path d="m4 2 4 4-4 4" />}
    {dir === 'left' && <path d="m8 2-4 4 4 4" />}
    {dir === 'down' && <path d="m2 4 4 4 4-4" />}
  </svg>
);

const Lock = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M17 10V8a5 5 0 0 0-10 0v2H5.8v11h12.4V10Zm-8-2a3 3 0 0 1 6 0v2H9Z" />
  </svg>
);

const Cross = ({ s = 12 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

const Tick = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="m4 13 5 5L20 6" />
  </svg>
);

/* ---------- the shell ---------- */

export function SnleExam({ bank, initial, onPersist, onFinish, onExit }: Props) {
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
  const [prefs, setPrefs] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dialog, setDialog] = useState<null | 'sec1' | 'sec2' | 'test1' | 'test2' | 'exit'>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const opened = useRef(false);
  const openDialog = (kind: NonNullable<typeof dialog>, trigger?: HTMLElement) => {
    if (!opened.current) opener.current = trigger ?? (document.activeElement as HTMLElement | null);
    setDialog(kind);
  };
  // Escape opens the way out, the one key the general shell binds. Options and the Next control are
  // native buttons, so Tab and Enter already work; this was the only key with no equivalent.
  // Escape asks the way out when nothing is open, and CLOSES the dialog when one is. It used to swap
  // the confirm for the exit dialog in the same container, so the question being asked changed
  // underneath the reader while the overlay stayed put - the one thing Escape must never do.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!opened.current) opener.current = document.activeElement as HTMLElement | null;
      setDialog((current) => current ? null : 'exit');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A confirmation belongs to the surface it was asked on. The break, the introduction and the paper
  // are different surfaces, and a selected confirmation must not survive into the next one. Before
  // this, a pending exit was carried across the break because the break shell had no dialog host to
  // open it in, and then appeared over the first item of block 2 - a question the candidate never
  // asked at that moment, one reflexive press from abandoning a timed block.
  const surface = intro ? 'intro' : state.phase;
  const surfaceRef = useRef(surface);
  useLayoutEffect(() => {
    if (surfaceRef.current === surface) return;
    surfaceRef.current = surface;
    // Clear only a confirmation that is still selected. The focus restoration below belongs to the
    // dialog effect and needs opened/opener intact, so this must not touch them.
    if (dialog) setDialog(null);
  }, [surface, dialog]);

  // The five confirmations share one naming, focus and keyboard path. The surrounding exam
  // controls are inert while a confirmation is rendered, never the overlay or its ancestor.
  useLayoutEffect(() => {
    const shell = shellRef.current;
    const el = dialog ? shell?.querySelector<HTMLElement>(':scope > .sn-ov > .sn-dlg[data-confirmation]') : null;
    if (!el) {
      if (!opened.current) return;
      opened.current = false;
      // A timeout can move to the break with the confirmation still selected. Do not let it
      // reopen when the next question renders.
      if (dialog) setDialog(null);
      const prev = opener.current;
      opener.current = null;
      // The exam may advance to the break and remove Finish Section, or the opener may have
      // become disabled. Only try the original control if it still belongs to this shell.
      const candidates = [prev, ...['.sn-q.cur', '.sn-ft .sn-btn.next:not([disabled])', '.sn-hd .sn-exit']
        .map((selector) => shell?.querySelector<HTMLElement>(selector))];
      for (const node of candidates) {
        if (!node || !shell?.contains(node) || node.closest('[inert]') || node.matches(':disabled')) continue;
        node.focus({ preventScroll: true });
        if (document.activeElement === node) break;
      }
      return;
    }
    if (!dialog) return;
    opened.current = true;
    const hd = el.querySelector<HTMLElement>('.sn-dlg-hd');
    const titleId = `sn-dlg-title-${dialog}`;
    if (hd) hd.id = titleId;
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-modal', 'true');
    if (hd) el.setAttribute('aria-labelledby', titleId);
    el.tabIndex = -1;
    const focusables = () => [...el.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((n) => !n.matches(':disabled') && n.offsetParent !== null);
    (focusables()[0] ?? el).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [dialog, state.phase, intro]);

  // the browser back gesture asks the same question instead of dropping him somewhere else
  useEffect(() => {
    const ask = () => openDialog('exit');
    window.addEventListener('ng:exit-ask', ask);
    return () => window.removeEventListener('ng:exit-ask', ask);
  }, []);
  const [showTotal, setShowTotal] = useState(false);
  const [alertBand, setAlertBand] = useState(0);
  /** how long this section actually is, so a 10-minute drill never warns at 15 */
  const [sectionMins, setSectionMins] = useState(() => Math.max(1, Math.round((initial.deadline - Date.now()) / 60000)));
  const [alertOff, setAlertOff] = useState(false);
  const [ended, setEnded] = useState<ExamResult | null>(null);
  const [filters, setFilters] = useState({ un: true, at: true, fl: true });
  const [locked, setLocked] = useState(false);
  const [scheme, setScheme] = useState(0);
  const [contrast, setContrast] = useState(100);
  const railRef = useRef<HTMLDivElement | null>(null);
  const [railMore, setRailMore] = useState(false);
  const gridRef = useRef<HTMLDivElement | null>(null);

  /* on open, bring the current question's tile into the middle of the grid */
  useEffect(() => {
    if (!review) return;
    const g = gridRef.current;
    if (!g) return;
    const el = g.querySelector('.sn-q.cur') as HTMLElement | null;
    if (!el) return;
    const gr = g.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    g.scrollTop += er.top - gr.top - gr.height / 2 + er.height / 2;
  }, [review]);

  const block = Math.min(state.part ?? 0, twoBlocks ? 1 : 0);
  useEffect(() => {
    setSectionMins(Math.max(1, Math.round((state.deadline - Date.now()) / 60000)));
  }, [block, state.phase]);
  const blockStart = block === 0 ? 0 : half;
  const blockItems = block === 0 ? items.slice(0, half) : items.slice(half);
  const localIndex = Math.max(0, Math.min(blockItems.length - 1, state.index - blockStart));
  const item = blockItems[localIndex];
  const left = state.deadline - now;
  const breakLeft = state.breakEndsAt ? state.breakEndsAt - now : 0;
  const totalLeft = left + (block === 0 && twoBlocks ? (state.blockMinutes ?? spec.parts[1].minutes) * 60000 : 0);

  const update = (patch: Partial<ExamState>) => setState((prev) => ({ ...prev, ...patch }));

  useEffect(() => { onPersist(state); }, [state]);
  useEffect(() => { markSeen([state.itemIds[0]]); }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const answeredInBlock = blockItems.filter((it) => answeredYes(state.answers[it.id])).length;
  const flaggedInBlock = blockItems.filter((it) => state.flags[it.id]).length;
  const progress = blockItems.length ? Math.round((answeredInBlock / blockItems.length) * 100) : 0;

  // 30 / 15 / 5 minute alerts, only for bands shorter than the section itself
  useEffect(() => {
    if (state.phase !== 'exam' || intro || ended) return;
    const mins = Math.ceil(left / 60000);
    const band = [30, 15, 5].filter((b) => b < sectionMins).find((b) => mins <= b) ?? 0;
    if (band !== alertBand) { setAlertBand(band); setAlertOff(false); }
  }, [left, state.phase, intro, ended, sectionMins]);

  // time up
  useEffect(() => {
    if (ended || intro || state.phase !== 'exam') return;
    if (left > 0) return;
    if (block === 0 && twoBlocks) startBreak();
    else endSection('timeout');
  }, [left, state.phase, intro, ended]);

  // the break pool runs down on its own; when it empties, block two starts and the overrun
  // comes off block two, which is what SCFHS requires
  useEffect(() => {
    if (ended || state.phase !== 'break') return;
    const endsAt = state.breakEndsAt ?? 0;
    if (Date.now() < endsAt) return;
    update({ phase: 'exam', part: 1, index: half, deadline: endsAt + (state.blockMinutes ?? spec.parts[1].minutes) * 60000, limitMs: (state.blockMinutes ?? spec.parts[1].minutes) * 60000 });
  }, [now, state.phase, ended]);

  // keep the current question button in view
  useEffect(() => {
    const el = railRef.current?.querySelector('.sn-q.cur') as HTMLElement | null;
    if (el && railRef.current) {
      const r = railRef.current;
      const top = el.offsetTop;
      if (top < r.scrollTop || top + el.offsetHeight > r.scrollTop + r.clientHeight) r.scrollTop = top - 20;
      // on a phone the rail is one horizontal strip and a block is 100 cells, so the current one
      // is usually past the right edge; bring it back the same way
      if (r.scrollWidth > r.clientWidth + 1) {
        const left = el.offsetLeft;
        if (left < r.scrollLeft || left + el.offsetWidth > r.scrollLeft + r.clientWidth) {
          r.scrollLeft = Math.max(0, left - 8);
        }
      }
    }
  }, [localIndex, block, state.phase]);

  // the rail hides its scrollbar, so it has to say when it runs past the edge rather than leave a
  // student to discover it. Recomputed on scroll, resize and whenever the rail's contents change.
  useEffect(() => {
    const r = railRef.current;
    if (!r) return;
    const check = () => setRailMore(r.scrollWidth - r.clientWidth - r.scrollLeft > 4);
    check();
    r.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(r);
    return () => {
      r.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      ro?.disconnect();
    };
  }, [state.itemIds.length, state.part, state.phase, intro, ended]);

  const startTest = () => {
    setIntro(false);
    update({ phase: 'exam', part: 0, index: 0, deadline: Date.now() + (state.blockMinutes ?? spec.parts[0].minutes) * 60000, limitMs: (state.blockMinutes ?? spec.parts[0].minutes) * 60000 });
  };

  function resumeBlockTwo() {
    /* Leaving early forfeits the rest of the pool; nothing rolls into block 2. This is also the one
       deliberate early exit from the break, so it is the one place that records the break as used -
       the same rule the other exam shell follows, applied here because this shell keeps its own
       attempt state and has no break callback from the page around it. */
    update({ phase: 'exam', part: 1, index: half, deadline: Date.now() + (state.blockMinutes ?? spec.parts[1].minutes) * 60000, limitMs: (state.blockMinutes ?? spec.parts[1].minutes) * 60000, breakUsed: true });
  }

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
      deadline: state.deadline,
      limitMs: state.limitMs ?? (state.blockMinutes ?? spec.parts[state.part].minutes) * 60000,
      /* which block ran out, and how many there are: the result screen cannot say "the paper's limit
         was 12 minutes" about a two-block paper whose limit is the sum of both. */
      part: state.part ?? 0,
      blocks: spec.parts.length,
    };
    setEnded(result);
    onPersist(state);
    /* Straight to the score, whether the section was finished or the clock ran out on it. The
       "Test: complete / Exit Test" screen that used to sit here read like leaving rather than
       finishing, so a reader who had just submitted pressed nothing and concluded the mock ended
       with no score. The submit is the finish; the result is the next screen. */
    onFinish(result);
  }

  const setAnswer = (a: Answer) => {
    if (!item) return;
    update({ answers: { ...state.answers, [item.id]: a } });
  };
  const choose = (k: number) => {
    if (!item) return;
    const current = state.answers[item.id];
    setAnswer(typeof current === 'number' && current === k ? null : k);
  };
  const goTo = (local: number) => {
    update({ index: blockStart + local });
    if (!locked) setReview(false);
  };
  const back = () => { if (localIndex > 0) goTo(localIndex - 1); };
  const next = () => { if (localIndex < blockItems.length - 1) goTo(localIndex + 1); };
  const toggleFlag = () => { if (item) update({ flags: { ...state.flags, [item.id]: !state.flags[item.id] } }); };

  /* One way to end the section, called by the clock and by the confirm buttons alike. Two entry
     points that each decide for themselves is how a dialog button can end up declining while the
     clock submits cleanly; with one function there is nothing for them to disagree about. */
  const endSection = (reason: 'submitted' | 'timeout') => {
    if (reason === 'submitted' && block === 0 && twoBlocks) startBreak();
    else finishNow(reason);
  };

  const finishSection = () => {
    if (block === 0 && twoBlocks) startBreak();
    else finishNow('submitted');
  };

  const schemes = [
    { name: 'Default colour scheme', bg: '#ffffff', fg: '#1A1A1A', panel: '#F5F7F8' },
    { name: 'Black text, cream background', bg: '#FBF3D5', fg: '#1A1A1A', panel: '#F3E9C6' },
    { name: 'Blue text, white background', bg: '#ffffff', fg: '#123C8C', panel: '#EEF2FB' },
    { name: 'Black text, yellow background', bg: '#FFF6A8', fg: '#1A1A1A', panel: '#F7EC8C' },
    { name: 'Black text, white background', bg: '#ffffff', fg: '#1A1A1A', panel: '#F5F7F8' },
    { name: 'Yellow text, black background', bg: '#1A1A1A', fg: '#FFE97A', panel: '#262626' },
    { name: 'Light blue text, black background', bg: '#1A1A1A', fg: '#9FD2F5', panel: '#262626' },
    { name: 'Black text, light green background', bg: '#E4F6D4', fg: '#1A1A1A', panel: '#D6EEC2' },
    { name: 'Black text, light magenta background', bg: '#F8E1F4', fg: '#1A1A1A', panel: '#F0D2EB' },
  ];
  const sk = schemes[scheme];

  const shellStyle = {
    '--sn-bg': sk.bg,
    '--sn-fg': sk.fg,
    '--sn-panel': sk.panel,
    '--sn-contrast': String(contrast / 100),
  } as React.CSSProperties;

  /* ---------- chrome pieces ---------- */

  // React 18 treats inert as an HTML attribute, not a boolean prop. An empty string enables it;
  // omit it entirely when the modal is closed. Apply it to siblings so a timer alert or an already
  // open review/preferences overlay cannot remain reachable behind the confirmation.
  // A confirmation makes the surrounding controls inert in every phase that can show one. The break
  // carries its own exit control, so the break body has to be inert too, or the break text stays in
  // the accessibility tree behind the question being asked.
  const confirmationBackground = dialog && !ended && !intro
    && (state.phase === 'break' || (state.phase === 'exam' && item?.itemType === 'mcq'))
    ? { inert: '' } : {};
  const header = (opts: { leftA: string; leftB: string; clockLabel: string; clockValue: string; showProgress: boolean }) => (
    <div {...confirmationBackground} className="sn-hd">
      <div className="sn-hd-left">
        <div className="sn-hd-line"><b>{opts.leftA}</b></div>
        <div className="sn-hd-line">{opts.leftB}</div>
      </div>
      <div className="sn-hd-mid">
        <button className="sn-clockbtn" onClick={() => setShowTotal((v) => !v)} title="Click to switch between section time and total test time">
          <Clock />
          <span className="sn-hd-clock">
            <span className="sn-hd-clabel">{opts.clockLabel}</span>
            <span className="sn-hd-digits">{opts.clockValue}</span>
          </span>
        </button>
      </div>
      {opts.showProgress && (
        <div className="sn-hd-right">
          <div className="sn-prog" role="progressbar" aria-label="Exam progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${progress}%` }} />
          </div>
          <span className="sn-prog-label">Progress {progress}%</span>
        </div>
      )}
      {opts.showProgress && (
        <button className="sn-finish" onClick={(e) => openDialog(block === 0 && twoBlocks ? 'sec1' : 'test1', e.currentTarget)}>
          {block === 0 && twoBlocks ? 'Finish Section' : 'Finish Test'}
        </button>
      )}
      <button className="sn-exit" onClick={(e) => openDialog('exit', e.currentTarget)} title="Exit the exam" aria-label="Exit the exam">
        <Cross s={11} />
        <span className="sn-exit-long">Exit exam</span>
        {/* the phone header has no room for the full label, so the word shortens rather than
            disappearing, which is what it used to do below 560px */}
        <span className="sn-exit-short">Exit</span>
      </button>
    </div>
  );

  const strip = (
    <div {...confirmationBackground} className="sn-strip">
      <span className="sn-strip-test">Test: {TEST_NAME}</span>
      <span className="sn-strip-test short">Test: SNLE</span>
      <span className="sn-strip-cand">Candidate: {CANDIDATE}</span>
    </div>
  );

  const footer = (opts: { back?: boolean; next?: boolean; nextLabel?: string; start?: boolean; flag?: boolean; reviewOff?: boolean; onNext?: () => void }) => (
    <div {...confirmationBackground} className="sn-ft">
      <div className="sn-ft-left">
        <button className="sn-ic" onClick={() => setPrefs(true)} title="Preferences"><Gear /></button>
        <button className="sn-ic" onClick={() => setReview(true)} title="Section review" disabled={intro || !!ended || !!opts.reviewOff}><Grid /></button>
        <button className="sn-ic" onClick={() => setHelpOpen(true)} title="Help"><Help /></button>
      </div>
      <div className="sn-ft-right">
        {opts.flag && (
          <button className={'sn-flag' + (item && state.flags[item.id] ? ' on' : '')} onClick={toggleFlag} title="Flag this question">
            <FlagGlyph s={12} />
          </button>
        )}
        {opts.back && (
          <button className="sn-btn back" onClick={back} disabled={localIndex === 0}>
            <Chevron dir="left" /> Back
          </button>
        )}
        {opts.next && (
          <button className="sn-btn next" onClick={opts.onNext || (intro ? startTest : next)} disabled={!intro && !opts.onNext && localIndex >= blockItems.length - 1}>
            {opts.nextLabel || 'Next'} <Chevron dir="right" />
          </button>
        )}
        {opts.start && (
          <button className="sn-btn next wide" onClick={startTest}>Start the Test <Chevron dir="right" /></button>
        )}
      </div>
    </div>
  );

  /* ---------- screens ---------- */

  if (ended) {
    return (
      <div ref={shellRef} className="sn" style={shellStyle}>
        {header({ leftA: 'Test: complete', leftB: 'Section: closed', clockLabel: 'Session closed', clockValue: '00:00:00', showProgress: false })}
        {strip}
        <div {...confirmationBackground} className="sn-body">
          <div className="sn-rail" />
          <main className="sn-main">
            <div className="sn-end">
              <h1>Your answers have been submitted</h1>
              <button className="sn-btn next wide" onClick={() => onFinish(ended)}>Exit Test <Chevron dir="right" /></button>
            </div>
          </main>
        </div>
        {footer({})}
      </div>
    );
  }

  if (state.phase === 'break') {
    return (
      <div ref={shellRef} className="sn" style={shellStyle}>
        {header({ leftA: 'Section: Break', leftB: 'Block 2 follows', clockLabel: 'Total Break Time Remaining', clockValue: hms(breakLeft), showProgress: false })}
        {strip}
        <div {...confirmationBackground} className="sn-body">
          <div className="sn-rail" />
          <main className="sn-main">
            <div className="sn-break">
              <h1>Scheduled Break</h1>
              <div className="sn-candbox">{CANDIDATE}</div>
              <p className="sn-stop"><b>STOP!</b> Please read this message.</p>
              <p>You have a break pool of {spec.breakMinutes} minutes between the two blocks. Time you do not use is not added to block 2.</p>
              <p>If you take longer than {spec.breakMinutes} minutes, block 2 starts automatically and the extra time is deducted from your {state.blockMinutes ?? spec.parts[1].minutes} minutes for that block.</p>
              <p><b>WARNING:</b> during a break you may not use study materials or a phone, and you may not talk to other candidates about this examination.</p>
              <p>Click <b>Next</b> when you are ready to start block 2.</p>
              <div className="sn-break-times">
                <div><span>Total Break Time Remaining</span><b>{hms(breakLeft)}</b></div>
                <div><span>Block 2 time</span><b>{hms((state.blockMinutes ?? spec.parts[1].minutes) * 60000)}</b></div>
              </div>
            </div>
          </main>
        </div>
        {footer({ next: true, nextLabel: 'Next', reviewOff: true, onNext: resumeBlockTwo })}
        {dialog === 'exit' && <React.Fragment key={dialog}>{exitDialog()}</React.Fragment>}
        {prefs && preferencesOverlay()}
        {helpOpen && helpOverlay()}
      </div>
    );
  }

  if (intro) {
    return (
      <div ref={shellRef} className="sn" style={shellStyle}>
        {header({ leftA: 'Page: 1', leftB: 'Section: Introduction', clockLabel: 'Introduction Time Remaining', clockValue: '00:10:00', showProgress: false })}
        {strip}
        <div {...confirmationBackground} className="sn-body">
          <div className="sn-rail">
            <div className="sn-rail-scroll">
              <button className="sn-q cur">1</button>
            </div>
          </div>
          <main className="sn-main">
            <div className="sn-intro">
              <h1>Welcome to the {TEST_NAME}</h1>
              <h2>Exam Overview</h2>
              <p>This examination has 200 multiple-choice questions, each with four options and one best answer. The questions are split into two blocks of 100. You have 120 minutes for each block and a break pool of 30 minutes between them.</p>
              <table className="sn-table">
                <thead>
                  <tr><th>Section</th><th>Number of Screens</th><th>Allotted Time</th></tr>
                </thead>
                <tbody>
                  <tr><td>Introduction</td><td>1</td><td>10 minutes</td></tr>
                  <tr><td>Block 1</td><td>100</td><td>120 minutes</td></tr>
                  <tr><td>Break (pool)</td><td>1</td><td>30 minutes</td></tr>
                  <tr><td>Block 2</td><td>100</td><td>120 minutes</td></tr>
                </tbody>
              </table>
              <p>Once a block is finished you cannot return to it. Unanswered questions are scored as incorrect. You can move back and forward inside a block and change an answer before you finish the block.</p>
              <p><b>Click on the "Next" button to continue</b></p>
            </div>
          </main>
        </div>
        {footer({ next: true, nextLabel: 'Next', start: true })}
        {prefs && preferencesOverlay()}
        {helpOpen && helpOverlay()}
      </div>
    );
  }

  if (!item) return <div ref={shellRef} className="sn" style={shellStyle} />;

  if (item.itemType !== 'mcq') {
    return (
      <div ref={shellRef} className="sn" style={shellStyle}>
        {header({ leftA: `Question: ${localIndex + 1}`, leftB: `Section: ${block + 1}`, clockLabel: 'Section Time Remaining', clockValue: hms(left), showProgress: true })}
        {strip}
        <div {...confirmationBackground} className="sn-body">
          <div className="sn-rail" />
          <main className="sn-main">
            <div className="sn-panel">This question type is not part of the SNLE exam.</div>
          </main>
        </div>
        {footer({})}
      </div>
    );
  }

  const chosen = state.answers[item.id];
  const options = item.options || [];

  return (
    <div ref={shellRef} className="sn" style={shellStyle}>
      {header({
        leftA: `Question: ${localIndex + 1}`,
        leftB: `Section: ${block + 1}`,
        clockLabel: showTotal ? 'Total Test Time Remaining' : 'Section Time Remaining',
        clockValue: hms(showTotal ? totalLeft : left),
        showProgress: true,
      })}
      {strip}
      {alertBand > 0 && !alertOff && (
        <div {...confirmationBackground} className="sn-alert">
          <span>{alertBand} minutes remaining in this section</span>
          <button onClick={() => setAlertOff(true)} aria-label="Dismiss"><Cross s={10} /></button>
        </div>
      )}
      <div {...confirmationBackground} className="sn-body">
        <div className="sn-rail" data-more={railMore ? '1' : '0'}>
          <div className="sn-rail-scroll" ref={railRef}>
            {blockItems.map((it, k) => {
              const att = answeredYes(state.answers[it.id]);
              const cur = k === localIndex;
              const fl = !!state.flags[it.id];
              return (
                <button
                  key={it.id}
                  className={'sn-q' + (att ? ' att' : '') + (cur ? ' cur' : '')}
                  onClick={() => goTo(k)}
                  aria-current={cur ? 'true' : undefined}
                  aria-label={`Question ${k + 1}${att ? ', answered' : ''}${fl ? ', flagged' : ''}`}
                >
                  <span>{k + 1}</span>
                  {fl && <FlagGlyph s={9} />}
                </button>
              );
            })}
          </div>
          <span className="sn-rail-cue" aria-hidden="true"><Chevron dir="right" s={14} /></span>
          {blockItems.length > 12 && (
            <button
              className="sn-rail-more"
              onClick={() => { const r = railRef.current; if (r) r.scrollTop += r.clientHeight - 40; }}
              aria-label="More questions"
            >
              <Chevron dir="down" s={12} />
            </button>
          )}
        </div>
        <main className="sn-main">
          <div className="sn-panel">{item.stem}</div>
          <div className="sn-opts">
            {options.map((text, k) => (
              <div className="sn-opt" key={k}>
                <span className="sn-opt-letter">{String.fromCharCode(65 + k)}</span>
                <button
                  className={'sn-opt-box' + (chosen === k ? ' sel' : '')}
                  onClick={() => choose(k)}
                  aria-pressed={chosen === k}
                >
                  {text}
                </button>
              </div>
            ))}
          </div>
        </main>
      </div>
      {footer({ back: true, next: true, flag: true })}

      {review && (
        <div {...confirmationBackground} className="sn-review" role="dialog" aria-label="Section Review">
          <div className="sn-review-hd">
            <span>Section Review</span>
            <div className="sn-review-hd-btns">
              <button className={'sn-circ' + (locked ? ' on' : '')} onClick={() => setLocked((v) => !v)} title="Lock the panel open"><Lock /></button>
              <button className="sn-circ" onClick={() => setReview(false)} title="Close"><Cross s={11} /></button>
            </div>
          </div>
          <div className="sn-filter">
            <div className="sn-filter-left">
              <span className="sn-filter-h">Filter by:</span>
              <label><input type="checkbox" checked={filters.un} onChange={() => setFilters((f) => ({ ...f, un: !f.un }))} /> Unattempted</label>
              <label><input type="checkbox" checked={filters.at} onChange={() => setFilters((f) => ({ ...f, at: !f.at }))} /> Attempted</label>
              <label><input type="checkbox" checked={filters.fl} onChange={() => setFilters((f) => ({ ...f, fl: !f.fl }))} /> Flagged</label>
            </div>
            <button className="sn-clear" onClick={() => setFilters({ un: true, at: true, fl: true })}>Clear</button>
          </div>
          <div className="sn-grid" ref={gridRef}>
            {blockItems.map((it, k) => {
              const att = answeredYes(state.answers[it.id]);
              const fl = !!state.flags[it.id];
              if (att && !filters.at) return null;
              if (!att && !filters.un) return null;
              if (fl && !filters.fl) return null;
              return (
                <button
                  key={it.id}
                  className={'sn-q tile' + (att ? ' att' : '') + (k === localIndex ? ' cur' : '')}
                  onClick={() => goTo(k)}
                >
                  <span>{k + 1}</span>
                  {fl && <FlagGlyph s={8} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {dialog && <React.Fragment key={dialog}>{dialogOverlay()}</React.Fragment>}
      {prefs && preferencesOverlay()}
      {helpOpen && helpOverlay()}
    </div>
  );

  /* ---------- overlays ---------- */

  // Hoisted on purpose: the exam render calls dialogOverlay() from a return statement that sits above
  // this section of the component body, so anything the overlays use must exist before it is reached.
  function dialogButton(label: string, onClick: () => void, glyph: 'tick' | 'cross') {
    return (
      <button className="sn-dlg-btn" type="button" onClick={onClick}>
        <span className="sn-dlg-glyph">{glyph === 'tick' ? <Tick /> : <Cross s={13} />}</span>
        {label}
      </button>
    );
  }

  // The way out is the one confirmation that belongs to every phase with an exit control, so it is
  // built here rather than inside dialogOverlay: the break shell needs the same dialog, and a dialog
  // only one shell could render is what let a pending exit wait for the next block to appear.
  function exitDialog() {
    return (
      <div className="sn-ov">
        <div className="sn-dlg" data-confirmation="">
          <div className="sn-dlg-hd">Exit the exam?</div>
          <div className="sn-dlg-body center">
            <div className="sn-warn" aria-hidden="true">!</div>
            <p className="sn-dlg-warn">
              Leaving now <b>abandons this attempt</b>. Nothing you have answered is scored and this mock is not saved.
            </p>
            <p className="sn-dlg-sub">You will go back to the Mock exam screen, where you can start a fresh attempt.</p>
            <div className="sn-dlg-row">
              {dialogButton('Stay in the exam', () => setDialog(null), 'tick')}
              {dialogButton('Exit and abandon', () => { setDialog(null); onExit(); }, 'cross')}
            </div>
          </div>
        </div>
      </div>
    );
  }

  function dialogOverlay() {
    const unanswered = blockItems.length - answeredInBlock;
    const flagged = flaggedInBlock;
    const yes = dialogButton;
    if (dialog === 'sec1') {
      return (
        <div className="sn-ov">
          <div className="sn-dlg" data-confirmation="">
            <div className="sn-dlg-hd">Confirm Finish section</div>
            <div className="sn-dlg-body">
              <p>If you select <b>Finish Section</b>, you will not be able to return to the section.</p>
              <p>Are you sure you would like to <b>finish this section</b>?</p>
              {yes('Yes, I would like to finish this section', () => {
                if (unanswered > 0 || flagged > 0) setDialog('sec2');
                else { setDialog(null); endSection('submitted'); }
              }, 'tick')}
              {yes('No, I would like to return to this section', () => setDialog(null), 'cross')}
            </div>
          </div>
        </div>
      );
    }
    if (dialog === 'sec2') {
      return (
        <div className="sn-ov">
          <div className="sn-dlg" data-confirmation="">
            <div className="sn-dlg-hd">Confirm Finish section</div>
            <div className="sn-dlg-body center">
              <div className="sn-warn" aria-hidden="true">!</div>
              <p className="sn-dlg-warn">
                If you select <b>Finish Section</b>, your answers will be submitted and you will not be able to return to this section.
              </p>
              <p className="sn-dlg-sub">
                {unanswered > 0 ? `${unanswered} question${unanswered === 1 ? '' : 's'} in this section ${unanswered === 1 ? 'is' : 'are'} unanswered. ` : ''}
                {flagged > 0 ? `${flagged} flagged.` : ''}
              </p>
              <div className="sn-dlg-row">
                {yes('Finish Section', () => { setDialog(null); endSection('submitted'); }, 'tick')}
                {yes('Cancel', () => setDialog(null), 'cross')}
              </div>
            </div>
          </div>
        </div>
      );
    }
    if (dialog === 'exit') return exitDialog();
    if (dialog === 'test1') {
      return (
        <div className="sn-ov">
          <div className="sn-dlg" data-confirmation="">
            <div className="sn-dlg-hd">Confirm Finish</div>
            <div className="sn-dlg-body center">
              <div className="sn-qmark" aria-hidden="true">?</div>
              <p>Are you sure you would like to finish the test?</p>
              <div className="sn-dlg-row">
                {yes('Finish', () => {
                  if (unanswered > 0 || flagged > 0) setDialog('test2');
                  else { setDialog(null); finishNow('submitted'); }
                }, 'tick')}
                {yes('Cancel', () => setDialog(null), 'cross')}
              </div>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="sn-ov">
        <div className="sn-dlg" data-confirmation="">
          <div className="sn-dlg-hd">Confirm Finish</div>
          <div className="sn-dlg-body center">
            <div className="sn-qmark" aria-hidden="true">?</div>
            <p>If you select Finish, your answers will be submitted and you will not be able to return to the exam.</p>
            {/* The affirmative sits in the same place in every confirm on this screen. It did not:
                this one put Cancel first while the confirm before it put Finish first, so a reader who
                tapped Finish twice in the same spot cancelled their own submission and got no
                explanation. Two confirms in a row must not move the button under the finger. */}
            <div className="sn-dlg-row">
              {yes('Finish', () => { setDialog(null); finishNow('submitted'); }, 'tick')}
              {yes('Cancel', () => setDialog(null), 'cross')}
            </div>
          </div>
        </div>
      </div>
    );
  }

  function preferencesOverlay() {
    return (
      <div {...confirmationBackground} className="sn-ov">
        <div className="sn-dlg sn-dlg-prefs">
          <div className="sn-dlg-hd">Preferences <span className="sn-dlg-hd-ic"><Gear /></span></div>
          <div className="sn-dlg-body">
            <div className="sn-schemes">
              {schemes.map((s, i) => (
                <button
                  key={s.name}
                  className={'sn-scheme' + (i === 0 ? ' wide' : '') + (i === scheme ? ' on' : '')}
                  style={{ background: s.bg, color: s.fg }}
                  onClick={() => setScheme(i)}
                >
                  {s.name}
                </button>
              ))}
            </div>
            <div className="sn-contrast">
              <span>Contrast</span>
              <input type="range" min={20} max={100} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
              <span className="sn-badge">{contrast}%</span>
            </div>
            <div className="sn-dlg-row left">
              <button className="sn-dlg-btn small" onClick={() => setPrefs(false)}><span className="sn-dlg-glyph"><Tick /></span> OK</button>
              <button className="sn-dlg-btn small" onClick={() => { setScheme(0); setContrast(100); setPrefs(false); }}><span className="sn-dlg-glyph"><Cross s={12} /></span> Cancel</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function helpOverlay() {
    return (
      <div {...confirmationBackground} className="sn-ov">
        <div className="sn-dlg">
          <div className="sn-dlg-hd">Help</div>
          <div className="sn-dlg-body">
            <p><b>Moving through a block.</b> Back and Next move one question at a time. The number buttons on the left jump to any question in the block.</p>
            <p><b>Flag.</b> The flag marks a question for review. It does not change your answer.</p>
            <p><b>Section Review.</b> The grid icon opens the review panel: filter by unattempted, attempted or flagged, then click a number to jump.</p>
            <p><b>Finishing.</b> Finish Section sits at the top right. After block 1 it takes you to the break; after block 2 it ends the test. A block cannot be reopened.</p>
            <p><b>Time.</b> Click the clock to switch between section time and total test time. Alerts appear at 30, 15 and 5 minutes.</p>
            <div className="sn-dlg-row left">
              <button className="sn-dlg-btn small" onClick={() => setHelpOpen(false)}><span className="sn-dlg-glyph"><Tick /></span> Close</button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
