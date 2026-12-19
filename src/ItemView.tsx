import React, { useEffect, useRef, useState } from 'react';
import { InHouseNote, PracticeCredit, practiceCreditOf } from './practiceCredit';
import { Answer, Item, bowtieBuckets, bowtieColumns, hasSession, highlightAsked, isCorrect, keyAuthRefused, matrixColumns, matrixRows } from './bank';
import { useItemKeys } from './keys';

/* How long the key may be missing before the page says so. Long enough that a slow-but-working load
   never shows it, short enough that a genuinely failed request is not silent. */
export const KEY_NOTICE_AFTER_MS = 4000;

/* The sentence has one condition, kept here so a fixture can ask the screen's own question instead
   of a copy of it. `due` is the delay's own state: it starts false, the timer sets it, and the effect
   clears it the moment the key stops being missing - which is why a key that arrives late takes the
   apology away rather than leaving one about a key that has since turned up. */
export function keyNoticeVisible(p: {
  reveal: boolean | undefined; keyCount: number; due: boolean;
  hideKeyNotice?: boolean; session: boolean; refused: boolean;
}): boolean {
  return p.reveal === true && p.keyCount === 0 && p.due && !p.hideKeyNotice && p.session && !p.refused;
}

type Props = {
  item: Item;
  answer: Answer;
  onChange: (a: Answer) => void;
  mode: 'exam' | 'app';
  reveal?: boolean;
  disabled?: boolean;
  /* Signed out: the controls are shown but not live, so nothing reads as a dead tap. */
  locked?: boolean;
  /** true when the case stem on screen already contains this item's context */
  hideContext?: boolean;
  /** number the choices A, B, C ... instead of 1, 2, 3 ... */
  letters?: boolean;
  /** options the candidate has struck out, by index */
  struck?: number[];
  /** right-click on an option strikes it out; the delivery clients both do this */
  onStrike?: (i: number) => void;
  /** stated maximum for a multiple-response item; 0 means no maximum */
  maxSelections?: number;
  /** called when the candidate tries to pick one more than the item allows */
  onMaxHit?: () => void;
  /** the screen around the item already says the key did not arrive, so do not say it twice */
  hideKeyNotice?: boolean;
};

const INSTRUCTION: Record<string, string> = {
  mcq: 'Select the one best answer.',
  case_study: 'Select the one best answer.',
  sata: 'Select all that apply.',
  cloze: 'Complete the sentence by choosing from the list of options.',
  highlight: 'Click to highlight the finding that answers the instruction.',
  matrix: 'For each row, select one option.',
  bowtie: 'Complete the grid. Each column takes two selections.',
};

/** Split a paragraph so each option phrase inside it becomes a clickable span. */
function segments(stem: string, options: string[]) {
  type Hit = { start: number; end: number; opt: number };
  const hits: Hit[] = [];
  options.forEach((phrase, opt) => {
    if (!phrase) return;
    const at = stem.indexOf(phrase);
    if (at >= 0) hits.push({ start: at, end: at + phrase.length, opt });
  });
  hits.sort((a, b) => a.start - b.start);
  const out: { text: string; opt?: number }[] = [];
  let cursor = 0;
  hits.forEach((h) => {
    if (h.start < cursor) return;
    if (h.start > cursor) out.push({ text: stem.slice(cursor, h.start) });
    out.push({ text: stem.slice(h.start, h.end), opt: h.opt });
    cursor = h.end;
  });
  if (cursor < stem.length) out.push({ text: stem.slice(cursor) });
  return { parts: out, found: hits.length };
}


/** Bold the operative keyword the way the NCLEX preview does ("first", "most", "best", ...). */
const KEY = /\b(first|initial|priority|prioritize|most|best|immediately|next|correct|highest|lowest|least|require|requires)\b/i;
function boldKey(text: string) {
  const m = KEY.exec(text);
  if (!m) return text;
  return (
    <>
      {text.slice(0, m.index)}
      <b>{m[0]}</b>
      {text.slice(m.index + m[0].length)}
    </>
  );
}

/** Split a stem into the context paragraph and the instruction sentence the preview bullets. */
function splitAsk(stem: string) {
  const parts = stem.trim().split(/(?<=[.?])\s+/).filter(Boolean);
  if (parts.length < 2) return { context: '', ask: stem.trim() };
  return { context: parts.slice(0, -1).join(' '), ask: parts[parts.length - 1] };
}

const instructionSentence = (stem: string) => {
  const parts = stem.split(/(?<=[.?])\s+/);
  const hit = [...parts].reverse().find((p) => /\b(click|select|choose|highlight)\b/i.test(p));
  return (hit || parts[parts.length - 1] || '').trim();
};


/** The bow-tie diagram: the target boxes plus the connector lines between them,
    drawn from measured positions so the lines meet the boxes exactly. */
function BowtieDiagram({ children, version }: { children: React.ReactNode; version: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [lines, setLines] = useState<{ x1: number; y1: number; x2: number; y2: number }[]>([]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const slots = (sel: string) => Array.from(el.querySelectorAll(sel)) as HTMLElement[];
      const left = slots('.bt-left .bt-slot');
      const mid = slots('.bt-centre .bt-slot');
      const right = slots('.bt-right .bt-slot');
      const edge = (n: HTMLElement, side: 'l' | 'r') => {
        const r = n.getBoundingClientRect();
        return { x: (side === 'r' ? r.right : r.left) - box.left, y: r.top - box.top + r.height / 2 };
      };
      const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
      const centre = el.querySelector('.bt-centre') as HTMLElement | null;
      if (centre && (left.length || right.length)) {
        const c = centre.getBoundingClientRect();
        const clampY = (y: number) => Math.min(Math.max(y, c.top + 10 - box.top), c.bottom - 10 - box.top);
        left.forEach((l) => {
          const a = edge(l, 'r');
          out.push({ x1: a.x, y1: a.y, x2: c.left - box.left, y2: clampY(a.y) });
        });
        right.forEach((r) => {
          const b = edge(r, 'l');
          out.push({ x1: c.right - box.left, y1: clampY(b.y), x2: b.x, y2: b.y });
        });
      } else {
        mid.forEach((m) => {
          left.forEach((l) => { const a = edge(l, 'r'); const b = edge(m, 'l'); out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }); });
          right.forEach((r) => { const a = edge(m, 'r'); const b = edge(r, 'l'); out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }); });
        });
      }
      setLines(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [version]);

  return (
    <div className="bt-diagram" ref={ref}>
      <svg className="bt-lines" aria-hidden="true">
        {lines.map((l, i) => (
          <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
        ))}
      </svg>
      {children}
    </div>
  );
}

export function ItemView({ item, answer, onChange, mode, reveal, disabled, locked, hideContext, letters, struck = [], onStrike, maxSelections = 0, onMaxHit, hideKeyNotice }: Props) {
  /* The answer key is asked for when the answer is checked, not when the question is drawn: a
     visitor who never answers never asks for it, and a signed-out visitor cannot ask at all. */
  const isCase = !!item.caseId;
  const type = item.itemType;
  /* The Gulf practice bank carries formats the SNLE paper never shows: select-all, matrix, cloze,
     highlight and case screens. A candidate choosing what to practise needs to know which items are
     shaped like the paper and which are not, so the item says so where it is met. The exam shell
     only ever receives four-option single-best-answer items, so this never appears there. */
  const offFormat = mode !== 'exam' && item.track === 'gulf' && item.itemType !== 'mcq';
  const offTag = offFormat ? <p className="iv-off">Not exam format</p> : null;
  const correctSet = new Set(item.correctIndices);
  /* No key, no verdict. The key arrives per item from the account database; when it does not
     arrive there is nothing to grade against, and grading anyway compares the pick with an empty
     set, so every answer is marked wrong in silence while the explanation still shows. The matrix
     branch already refuses this way; this is the same rule carried to the shapes that carry most
     of the bank. A key that has not arrived is not the same as a wrong answer. */
  const keyMissing = reveal === true && item.correctIndices.length === 0;
  const showVerdict = reveal === true && !keyMissing;
  /* The notice exists for a session whose key genuinely did not arrive. Signed out there is no key
     to arrive and the page already says answering needs an account, so the same sentence there
     describes a lost parcel nobody posted. */
  /* THE APOLOGY IS NOT A LOADING STATE, SO IT MUST NOT APPEAR WHILE THE PAGE IS STILL LOADING. The key
     is fetched per item from the account database, and until it lands keyMissing is true - which is the
     same condition as a key that never arrives. On a fast link with everything cached the sentence was
     present at first paint and gone by ~1s on three cold loads; on mobile data the bytes that must
     arrive before the key request can even start are a quarter of a megabyte, so a student on a slow
     connection reads "the answer key for this question did not arrive, so it is not graded" on every
     question they open. That sentence is right and specific for the case it was written for, and wrong
     for the case it was landing in.
     So the paint order is unchanged and the sentence waits: four seconds after the key is found missing
     it appears, and a normal load - where the key arrives in 189-731ms - never shows it at all. Not
     "hold the question until the key resolves" (that trades a wrong message for a blank screen on
     exactly the connections where the student gives up) and not "disable the options" (a student who
     picks before the key lands has still picked, and grading happens when the key arrives). */
  const [keyNoticeDue, setKeyNoticeDue] = useState(false);
  useEffect(() => {
    if (!keyMissing) { setKeyNoticeDue(false); return; }
    const t = setTimeout(() => setKeyNoticeDue(true), KEY_NOTICE_AFTER_MS);
    return () => clearTimeout(t);
  }, [keyMissing]);
  const keyNotice = keyNoticeVisible({
    reveal, keyCount: item.correctIndices.length, due: keyNoticeDue, hideKeyNotice,
    session: hasSession(), refused: keyAuthRefused(),
  }) ? (
    <p className="iv-note iv-nokey">The answer key for this question did not arrive, so it is not graded. This is not your answer being marked wrong.</p>
  ) : null;
  // Any item whose answer is a set keeps its own list. This used to name only sata and bowtie, so a
  // highlight item compared `answer === i` against an array and could never show as selected: every
  // click looked like it replaced the last one, aria-pressed stayed false, and after submit only the
  // correct segments were marked.
  const chosen = (i: number) =>
    Array.isArray(answer) ? (answer as number[]).includes(i) : answer === i;

  const instruction = INSTRUCTION[type] || INSTRUCTION.mcq;

  // ---------------------------------------------------------------- choices
  if (type === 'mcq' || type === 'case_study' || type === 'sata') {
    const multi = type === 'sata';
    const ask = splitAsk(item.stem);
    const set = (i: number) => {
      if (disabled) return;
      if (multi) {
        const list = Array.isArray(answer) ? [...(answer as number[])] : [];
        if (list.includes(i)) { onChange(list.filter((x) => x !== i)); return; }
        // the item states its own maximum; the client refuses the extra selection and says so
        if (maxSelections > 0 && list.length >= maxSelections) { onMaxHit?.(); return; }
        onChange([...list, i]);
      } else {
        onChange(i);
      }
    };
    return (
      <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
        {!isCase && !hideContext && ask.context && <p className="iv-stem">{ask.context}</p>}
        {!isCase && (
          <p className="iv-instr">
            <span className="iv-arrow" aria-hidden>➤</span>
            <span>{boldKey(ask.ask)}{multi && !/select all that apply/i.test(ask.ask) && <b> Select all that apply.</b>}</span>
          </p>
        )}
        {/* A role on the <ul> replaces its list role, which orphans every <li> inside it: axe reports
            that as "listitem" on the practice pages, and a reader loses the count of how many options
            there are. The list stays a list; the radios inside it carry their own semantics and the
            name lives on the list. */}
        <ul className="iv-opts" aria-label="Answer choices">
          {item.options.map((opt, i) => {
            const sel = chosen(i);
            const ok = showVerdict && correctSet.has(i);
            const bad = showVerdict && sel && !correctSet.has(i);
            // a multiple-response item earns or costs per option, so the mark says which
            const mark = multi && showVerdict ? (ok && sel ? '+1' : sel ? '-1' : ok ? 'missed' : '') : '';
            /* The verdict must not be carried by colour alone. The highlight branch already names its
               state in an aria-label; the option rows never did, so a reader was told which option
               they picked and nothing about whether it was right. Measured at 390 signed in on
               14 December: the two states differed by class 'ok'/'bad' and nothing else. */
            const verdict = showVerdict
              ? (ok && sel ? 'Correct answer, your answer'
                : ok ? 'Correct answer'
                : bad ? 'Your answer, incorrect'
                : '')
              : '';
            /* THE NAME CARRIES THE OPTION FIRST AND THEN THE VERDICT. Until 17 December the verdict
               went into aria-label on its own, and an aria-label REPLACES the name the wrapping label
               would have given - so a screen reader announced "Correct answer, your answer" and never
               the option it belonged to. The option text was still a sibling inside the same label,
               which is why a sighted reader saw everything and only the assistive path lost it. Found
               on 17 December by reading the computed name on a signed-in canary; the a11y sweep
               reports 0 violations on these pages because this is a naming quality, not a rule.
               Order matters: what you are on, then how it scored. With nothing to say the attribute
               is absent and the label's own text names the control, exactly as before. */
            const letter = letters ? String.fromCharCode(65 + i) : String(i + 1);
            const spoken = [verdict ? verdict.charAt(0).toLowerCase() + verdict.slice(1) : '', mark]
              .filter(Boolean).join(', ');
            const optionName = spoken ? letter + '. ' + opt + ', ' + spoken : undefined;
            return (
              <li key={i}>
                <label
                  onContextMenu={onStrike ? (e) => { e.preventDefault(); onStrike(i); } : undefined}
                  className={
                    'iv-opt' + (struck.includes(i) ? ' struck' : '') + (sel ? ' sel' : '') + (ok ? ' ok' : '') + (bad ? ' bad' : '')
                    + (multi && showVerdict && ok && sel ? ' earned' : '')
                    + (multi && showVerdict && ok && !sel ? ' missed' : '')
                    + (multi && showVerdict && !ok && sel ? ' cost' : '')
                  }
                >
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    name={item.id}
                    checked={sel}
                    disabled={disabled}
                    aria-label={optionName}
                    onChange={() => set(i)}
                  />
                  <span className="iv-n">{letters ? String.fromCharCode(65 + i) : i + 1}.</span>
                  {/* The badge is the FIRST child and floats: as a float it sits at the top right of
                      the text block and the text wraps around it, so a marked row keeps the same width
                      and height as an unmarked one. Appended after the text it becomes a flex item,
                      narrows the whole column and gives marked rows a different measure. */}
                  <span className="iv-text">
                    {(ok || bad) && (
                      <span className={'iv-state ' + (ok ? 'iv-state-ok' : 'iv-state-bad')} aria-hidden="true">
                        {ok ? 'Correct' : 'Your answer'}
                      </span>
                    )}
                    {opt}
                  </span>
                  {mark && <span className={'iv-mark ' + (mark === '+1' ? 'earned' : mark === '-1' ? 'cost' : 'missed')}>{mark}</span>}
                </label>
              </li>
            );
          })}
        </ul>
              </div>
    );
  }

  // ---------------------------------------------------------------- highlight
  if (type === 'highlight') {
    const { parts, found } = segments(item.stem, item.options);
    const picked = Array.isArray(answer) ? (answer as number[]) : [];
    const asked = highlightAsked(item);
    const hits = item.correctIndices.filter((x: number) => picked.includes(x)).length;
    const toggle = (i: number) => {
      if (disabled) return;
      const list = Array.isArray(answer) ? [...(answer as number[])] : [];
      onChange(list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);
    };
    return (
      <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
        {!isCase && <p className="iv-instr"><span className="iv-arrow" aria-hidden>➤</span>{instruction}</p>}
        {hideContext && found > 0 && (
          <ul className="iv-opts">
            {item.options.map((opt, i) => (
              <li key={i}>
                <button
                  type="button"
                  className={'iv-opt' + (chosen(i) ? ' sel' : '') + (showVerdict && correctSet.has(i) ? ' ok' : '') + (showVerdict && chosen(i) && !correctSet.has(i) ? ' bad' : '')}
                  onClick={() => toggle(i)}
                  aria-pressed={chosen(i)}
                >
                  <span className="iv-n">{letters ? String.fromCharCode(65 + i) : i + 1}.</span>
                  <span className="iv-text">{opt}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {hideContext ? null : found > 0 ? (
          <>
          <p className="iv-hl">
            {parts.map((p, k) =>
              p.opt === undefined ? (
                <span key={k}>{p.text}</span>
              ) : (
                <button
                  type="button"
                  key={k}
                  className={
                    'iv-hl-seg' + (chosen(p.opt) ? ' sel' : '') + (showVerdict && correctSet.has(p.opt) ? ' ok' : '') + (showVerdict && chosen(p.opt) && !correctSet.has(p.opt) ? ' bad' : '')
                  }
                  onClick={() => toggle(p.opt)}
                  aria-pressed={chosen(p.opt)}
                  aria-label={reveal
                    ? `${p.text}: ${chosen(p.opt) ? (correctSet.has(p.opt) ? 'selected, correct' : 'selected, wrong') : correctSet.has(p.opt) ? 'correct, not selected' : 'not selected'}`
                    : undefined}
                >
                  {p.text}
                </button>
              ),
            )}
          </p>
          {!reveal && (asked !== null || picked.length > 0) && (
            <p className="iv-hl-count" aria-live="polite">{asked !== null ? `${picked.length} of ${asked} selected` : `${picked.length} selected`}</p>
          )}
          {reveal && correctSet.size > 0 && (
            <p className="iv-hl-score" role="status">
              {hits} of {correctSet.size} findings
            </p>
          )}
          </>
        ) : (
          <>
            <p className="iv-stem">{item.stem}</p>
            <ul className="iv-opts">
              {item.options.map((opt, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className={'iv-opt' + (chosen(i) ? ' sel' : '') + (showVerdict && correctSet.has(i) ? ' ok' : '')}
                    onClick={() => toggle(i)}
                    aria-pressed={chosen(i)}
                  >
                    <span className="iv-n">{letters ? String.fromCharCode(65 + i) : i + 1}.</span>
                    <span className="iv-text">{opt}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
              </div>
    );
  }

  // ---------------------------------------------------------------- cloze
  if (type === 'cloze') {
    const blank = /_{2,}|\[\s*\]/.exec(item.stem);
    const before = blank ? item.stem.slice(0, blank.index) : item.stem;
    const after = blank ? item.stem.slice(blank.index + blank[0].length) : '';
    return (
      <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
        {!isCase && <p className="iv-instr"><span className="iv-arrow" aria-hidden>➤</span><span>{instruction}</span></p>}
        {isCase && <p className="iv-instr"><span className="iv-arrow" aria-hidden>➤</span><span>{boldKey(item.stem)}</span></p>}
        {!isCase && (
          <p className="iv-stem iv-cloze">
            {before}
            <select
              className={'iv-select' + (showVerdict ? (isCorrect(item, answer) ? ' ok' : ' bad') : '')}
              value={typeof answer === 'number' ? answer : ''}
              disabled={disabled}
              onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
              aria-label="Choose one option"
            >
              <option value="">Select…</option>
              {item.options.map((o, i) => (
                <option key={i} value={i}>{o}</option>
              ))}
            </select>
            {after}
          </p>
        )}
        {isCase && (
          <ul className="iv-opts">
            {item.options.map((opt, i) => (
              <li key={i}>
                <label className={'iv-opt' + (chosen(i) ? ' sel' : '') + (showVerdict && correctSet.has(i) ? ' ok' : '') + (showVerdict && chosen(i) && !correctSet.has(i) ? ' bad' : '')}>
                  <input type="radio" name={item.id} checked={chosen(i)} disabled={disabled} onChange={() => onChange(i)} />
                  <span className="iv-n">{letters ? String.fromCharCode(65 + i) : i + 1}.</span>
                  <span className="iv-text">{opt}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {showVerdict && !isCorrect(item, answer) && item.correctIndex >= 0 && (
          <p className="iv-note">Correct: {item.options[item.correctIndex]}</p>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- matrix
  if (type === 'matrix') {
    const cols = matrixColumns(item);
    const rows = matrixRows(item);
    /* The key for a matrix item comes from the account database, one row per statement. If it does
       not arrive there is nothing to grade against, so the screen says so instead of marking rows
       green or red: a missing key used to fall back to column 0 and call a right answer wrong. */
    const keyMissing = rows.some((r) => !Number.isFinite(r.correct));
    const showKey = reveal && !keyMissing;
    const ask = splitAsk(item.stem);
    const picks = Array.isArray(answer) ? (answer as number[]) : rows.map(() => -1);
    const set = (row: number, col: number) => {
      if (disabled) return;
      const next = rows.map((_, i) => (i === row ? col : picks[i] ?? -1));
      onChange(next);
    };
    return (
      <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
        {!isCase && !hideContext && ask.context && <p className="iv-stem">{ask.context}</p>}
        <p className="iv-instr"><span className="iv-arrow" aria-hidden>➤</span><span>{isCase ? item.stem : boldKey(ask.ask)}</span></p>
        <div className="iv-matrix-wrap">
          <table className="iv-matrix">
            <caption className="iv-matrix-cap">Each row needs one selection.</caption>
            <thead>
              <tr>
                <th scope="col">Assessment Findings</th>
                {cols.map((c) => <th key={c} scope="col">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={showKey ? (picks[ri] === r.correct ? 'ok' : 'bad') : ''}>
                  <th scope="row">{r.label}</th>
                  {cols.map((_, ci) => (
                    <td key={ci}>
                      <label className="iv-cell">
                        {/* The wrapping label's only text is the column header, so a screen reader
                            hears "With food" for every statement and cannot tell which one it is
                            answering - and on the two pages where that header text is empty, axe
                            reports the control as unlabelled outright. The accessible name has to
                            carry the row as well as the column. Found by the 248-page axe sweep on
                            15 December: rule "label", critical, 2 pages, 14 instances. */}
                        <input
                          type="radio"
                          name={`${item.id}-r${ri}`}
                          aria-label={`${r.label || `Statement ${ri + 1}`} - ${cols[ci] || `Option ${ci + 1}`}`}
                          checked={picks[ri] === ci}
                          disabled={disabled}
                          onChange={() => set(ri, ci)}
                        />
                        {showKey && r.correct === ci && <span className="iv-cell-mark" aria-hidden>✓</span>}
                        <span className="iv-cell-label">{cols[ci]}</span>
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {keyMissing && reveal ? (
          /* the review screen states this once above the item, and its reader cannot answer again */
          hideKeyNotice ? null : <p className="iv-note" role="status">This answer could not be checked: the key for this item did not arrive, so nothing here is marked right or wrong. Check your connection and answer it again.</p>
        ) : (
          <p className="iv-note">Note: each row must have 1 response option selected.</p>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- bowtie
  if (type === 'bowtie') {
    const cols = bowtieColumns(item);
    const buckets = bowtieBuckets(item);
    const ask = splitAsk(item.stem);
    // The bank carries the six correct choices but no column key, so no column names are invented:
    // the item renders as a plain multi-select and is scored on the set of six.
    if (!cols.length) {
      const need = item.correctIndices.length;
      const picks = Array.isArray(answer) ? (answer as number[]).filter((n) => n >= 0) : [];
      const toggle = (i: number) => {
        if (disabled) return;
        onChange(picks.includes(i) ? picks.filter((x) => x !== i) : [...picks, i]);
      };
      return (
        <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
          {!isCase && <p className="iv-stem">{item.stem}</p>}
          <p className="iv-instr"><span className="iv-arrow" aria-hidden>➤</span>Select the {need} that apply.</p>
          <ul className="iv-opts">
            {item.options.map((opt, i) => (
              <li key={i}>
                <label className={'iv-opt' + (picks.includes(i) ? ' sel' : '') + (showVerdict && correctSet.has(i) ? ' ok' : '') + (showVerdict && picks.includes(i) && !correctSet.has(i) ? ' bad' : '')}>
                  <input type="checkbox" checked={picks.includes(i)} disabled={disabled} onChange={() => toggle(i)} />
                  <span className="iv-n">{letters ? String.fromCharCode(65 + i) : i + 1}.</span>
                  <span className="iv-text">{opt}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="iv-note">Note: {need} selections are required.{reveal ? ` Correct selections: ${item.correctIndices.map((i) => i + 1).join(', ')}.` : ''}</p>
        </div>
      );
    }
    const slots: { col: number; k: number }[] = [];
    cols.forEach((c, ci) => { for (let k = 0; k < c.count; k++) slots.push({ col: ci, k }); });
    const picks = slots.map((_, i) => (Array.isArray(answer) ? Number((answer as number[])[i] ?? -1) : -1));
    const setSlot = (slot: number, value: number) => {
      if (disabled) return;
      const next = [...picks];
      next[slot] = value;
      onChange(next);
    };
    const used = new Set(picks.filter((n) => n >= 0));
    const rank = (name: string) => {
      const n = name.toLowerCase();
      return n.includes('action') ? 0 : (n.includes('condition') || n.includes('complication')) ? 1 : 2;
    };
    const bucketOf = (name: string) => {
      const n = name.toLowerCase();
      if (n.includes('action')) return 'left';
      if (n.includes('condition') || n.includes('complication')) return 'centre';
      return 'right';
    };
    const slotFor = (col: number) => slots.map((sl, si) => ({ sl, si })).filter((x) => x.sl.col === col);
    const place = (chip: number) => {
      if (disabled) return;
      const free = picks.findIndex((v) => v < 0);
      if (free >= 0) setSlot(free, chip);
    };
    const slotLabel = (name: string) => {
      const n = name.toLowerCase();
      if (n.includes('action')) return 'Action to Take';
      if (n.includes('parameter') || n.includes('monitor')) return 'Parameter to Monitor';
      return name;
    };
    const renderSlot = (col: number, name: string) =>
      slotFor(col).map(({ si }) => {
        const value = picks[si];
        const filled = value >= 0;
        return (
          <button
            key={si}
            type="button"
            className={'bt-slot' + (filled ? ' filled' : '')}
            onClick={() => setSlot(si, -1)}
            onDragOver={(e) => { e.preventDefault(); }}
            onDrop={(e) => {
              e.preventDefault();
              const v = Number(e.dataTransfer.getData('text/plain'));
              if (Number.isFinite(v) && v >= 0) setSlot(si, v);
            }}
            aria-label={filled ? `${slotLabel(name)}: ${item.options[value]}` : `Empty ${slotLabel(name)}`}
          >
            {filled ? item.options[value] : slotLabel(name)}
          </button>
        );
      });
    return (
      <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
        {!isCase && ask.context && <p className="iv-stem">{ask.context}</p>}
        <p className="iv-instr"><span className="iv-arrow" aria-hidden>➤</span><span>{isCase ? item.stem : boldKey(ask.ask)}</span></p>
        <BowtieDiagram version={picks.join(',') + cols.map((c) => c.name).join('|')}>
          {cols
            .map((c, ci) => ({ c, ci }))
            .sort((a, b) => rank(a.c.name) - rank(b.c.name))
            .map(({ c, ci }) => (
              <div key={c.name} className={'bt-col bt-' + bucketOf(c.name)}>
                {renderSlot(ci, c.name)}
              </div>
            ))}
        </BowtieDiagram>
        <div className="bt-bank" role="group" aria-label="Choices to place">
          {item.options.map((o, i) => (
            <button
              key={i}
              type="button"
              className={'bt-chip' + (used.has(i) ? ' used' : '')}
              draggable={!disabled && !used.has(i)}
              onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
              onClick={() => place(i)}
              disabled={disabled || used.has(i)}
            >
              {o}
            </button>
          ))}
        </div>
        <p className="iv-note">Note: {slots.length} selections in total. Click a choice to place it, or drag it into a box.</p>
      </div>
    );
  }

  // ---------------------------------------------------------------- fallback
  return (
    <div className={'iv iv-' + mode + (locked ? ' iv-locked' : '')}>{offTag}{keyNotice}
      <p className="iv-stem">{item.stem}</p>
      <ul className="iv-opts">
        {item.options.map((opt, i) => (
          <li key={i}>
            <label className={'iv-opt' + (chosen(i) ? ' sel' : '')}>
              <input type="radio" name={item.id} checked={chosen(i)} disabled={disabled} onChange={() => onChange(i)} />
              <span className="iv-n">{letters ? String.fromCharCode(65 + i) : i + 1}.</span>
              <span className="iv-text">{opt}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Per-option explanations, used in practice feedback and the end-of-exam review. */
export function Explanations({ item }: { item: Item }) {
  useItemKeys([item]);
  // A reason that is only whitespace is no reason: the block must not render a heading over nothing.
  const wrong = Object.keys(item.wrongExplanations)
    .map(Number)
    .filter((i) => (item.wrongExplanations[i] || '').trim())
    .sort((a, b) => a - b);
  const rowNotes = item.itemType === 'matrix' ? (item.rowNotes || []) : [];
  const kp = (item.keyPoint || '').trim();
  const dupKey = kp.length > 20 && item.explanationCorrect.toLowerCase().includes(kp.toLowerCase().slice(0, 40));
  /* Only a real source is printed: one with a url, or a policy that has no document behind it. A
     label with neither is a placeholder, and the rule is the same one the interview pages use - it
     renders nothing rather than a citation-shaped line with nothing behind it. */
  const credited = practiceCreditOf(item.id) !== null;
  const realSources = credited ? [] : (item.sources || []).filter((s) => (s.url || '').trim() !== '' || s.kind === 'policy');
  return (
    <div className="expl">
      <section className="expl-block expl-right">
        <h4>Why {item.correctIndices.length > 1 ? 'these are right' : 'this is right'}</h4>
        <p>{item.explanationCorrect}</p>
      </section>
      {rowNotes.length > 0 && (
        <section className="expl-block expl-wrong">
          <h4>Notes on the rows</h4>
          <ul>
            {rowNotes.map((note, k) => (
              <li key={k}><span className="expl-why">{note}</span></li>
            ))}
          </ul>
        </section>
      )}
      {wrong.length > 0 && (
        <section className="expl-block expl-wrong">
          <h4>Why the other options are wrong</h4>
          <ul>
            {wrong.map((i) => (
              <li key={i}>
                <span className="expl-opt">{i + 1}. {item.options[i]}</span>
                <span className="expl-why">{item.wrongExplanations[i]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {kp && !dupKey && (
        <section className="expl-block expl-key">
          <h4>Key point</h4>
          <p>{kp}</p>
        </section>
      )}
      {/* Where this item came from, when it came from somewhere: one quiet line under the
          explanation, because the reader wants the answer first and the provenance second. An item
          with no external source now says that in one line instead of rendering nothing: the bank is
          mostly written in-house, and a reader shown nothing cannot tell an in-house item from a
          sourced one whose credit failed to arrive. The in-house line carries no link and no licence,
          because there is nothing to link to. The shape and the licence rule for the sourced tier
          live in scripts/source-line.mjs. */}
      {credited ? <PracticeCredit id={item.id} /> : realSources.length ? null : <InHouseNote />}
      {realSources.map((s, i) => (
        <p className="note expl-src" key={i}>
          {s.kind === 'policy' ? 'Local policy \u00b7 ' : realSources.length > 1 ? `Source ${i + 1}: ` : 'Source: '}
          {s.url ? (
            <a href={s.url} target="_blank" rel="noopener noreferrer" title={s.fullTitle !== s.title ? s.fullTitle : undefined}>
              {s.title}
            </a>
          ) : (
            s.title
          )}
          {s.section ? `, ${s.section}` : ''}
          {s.licence ? ` (${s.licence})` : ''}
        </p>
      ))}
    </div>
  );
}
