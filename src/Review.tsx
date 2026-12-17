import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InHouseNote, PracticeCredit, practiceCreditOf } from './practiceCredit';
import { Answer, Item, answerIsBlank, bowtieBuckets, isCorrect, keyIsPending, keyMissing, matrixColumns, matrixRows } from './bank';
import { ItemView } from './ItemView';
import { useItemKeys } from './keys';

/* Question-by-question review after an attempt is submitted.
   Nothing here can run inside the exam: it only receives a finished result. */

type Row = { it: Item; a: Answer; ok: boolean; skipped: boolean; unknown: boolean; pending: boolean };

const LETTER = (i: number) => String.fromCharCode(65 + i);

const arr = (a: Answer): number[] => (Array.isArray(a) ? (a as number[]).filter((x) => typeof x === 'number' && x >= 0) : []);

/** Everything the candidate picked, written out in words, per item type. */
function pickedLabels(item: Item, a: Answer): string[] {
  if (a === null || a === undefined) return [];
  switch (item.itemType) {
    case 'mcq':
    case 'case_study':
    case 'cloze':
      return typeof a === 'number' && a >= 0 ? [`${LETTER(a)}. ${item.options[a]}`] : [];
    case 'sata':
    case 'highlight':
      return arr(a).map((i) => `${LETTER(i)}. ${item.options[i]}`);
    case 'matrix': {
      const rows = matrixRows(item);
      const cols = matrixColumns(item);
      return arr(a).map((c, r) => `${rows[r]?.label ?? `Row ${r + 1}`} → ${cols[c] ?? `column ${c + 1}`}`);
    }
    case 'bowtie': {
      const buckets = bowtieBuckets(item);
      const picks = arr(a);
      const out: string[] = [];
      buckets.forEach((b, k) => {
        const got = [picks[k * 2], picks[k * 2 + 1]].filter((x) => typeof x === 'number' && x >= 0);
        out.push(`${b.name}: ${got.length ? got.map((i) => item.options[i]).join(' · ') : 'nothing selected'}`);
      });
      return out;
    }
    default:
      return arr(a).map((i) => `${LETTER(i)}. ${item.options[i]}`);
  }
}

/** Every option index the candidate touched, whatever shape the answer has. */
const pickedIdx = (a: Answer): number[] => {
  if (a === null || a === undefined) return [];
  if (typeof a === 'number') return a >= 0 ? [a] : [];
  return arr(a);
};

/** The options the candidate picked that are not part of the key. */
function wrongPicks(item: Item, a: Answer): number[] {
  const key = new Set(item.correctIndices);
  if (item.itemType === 'matrix') {
    const rows = matrixRows(item);
    return arr(a).filter((c, r) => rows[r] && c !== rows[r].correct);
  }
  return pickedIdx(a).filter((i) => !key.has(i));
}

/** Key options the candidate left out (multi-select types only). */
function missedKey(item: Item, a: Answer): number[] {
  if (item.itemType === 'matrix') return [];
  const picked = new Set(pickedIdx(a));
  return item.correctIndices.filter((i) => !picked.has(i));
}

function correctLabels(item: Item, a: Answer): string[] {
  if (item.itemType === 'matrix') {
    const rows = matrixRows(item);
    const cols = matrixColumns(item);
    return rows.map((r, k) => {
      const mine = arr(a)[k];
      const answered = Number.isFinite(mine) && mine >= 0;
      const tail = !answered ? '  (not answered)' : mine === r.correct ? '' : `  (you chose ${cols[mine] ?? 'nothing'})`;
      return `${r.label} → ${cols[r.correct] ?? `column ${r.correct + 1}`}${tail}`;
    });
  }
  if (item.itemType === 'bowtie') {
    return bowtieBuckets(item).map((b) => `${b.name}: ${b.correct.map((i) => item.options[i]).join(' · ')}`);
  }
  return item.correctIndices.map((i) => `${LETTER(i)}. ${item.options[i]}`);
}

export function Review({ items, answers, title }: { items: Item[]; answers: Record<string, Answer>; title?: string }) {
  /* arrivedKeys is in the deps below on purpose: a verdict computed before the key landed is a
     verdict against an empty key, and re-rendering without recomputing kept it on screen. */
  const arrivedKeys = useItemKeys(items);
  const rows = useMemo<Row[]>(
    () =>
      items.map((it) => {
        const a = answers[it.id] ?? null;
        const ok = isCorrect(it, a);
        /* A set-type answer that holds no picks is the same state as a blank one: a candidate who
           selects an option and then clears it has answered nothing, and the screen must not explain
           a pick that is not there. */
        const blank = answerIsBlank(a);
        const unknown = keyMissing(it);
        /* asked for and not answered yet is a third thing again, and not a failure */
        return { it, a, ok, skipped: blank, unknown, pending: unknown && keyIsPending(it.id) };
      }),
    [items, answers, arrivedKeys],
  );

  /* Four groups, because there are four states, and the answer state is read first.
     A blank is skipped whether or not its key arrived: what the candidate did is the fact, and the
     key is ours. Counting it the other way round put every unanswered question under "Not marked"
     whenever its key was missing, which turned "nobody answered anything" and "the session ended"
     into a statement about marking. A question that was answered and whose key never came back is
     the one that is not marked, and that is what "Not marked" now holds. */
  const pending = rows.filter((r) => r.pending);
  const skipped = rows.filter((r) => !r.pending && r.skipped);
  const unmarked = rows.filter((r) => !r.pending && !r.skipped && r.unknown);
  const wrong = rows.filter((r) => !r.pending && !r.skipped && !r.unknown && !r.ok);
  const right = rows.filter((r) => !r.pending && !r.skipped && !r.unknown && r.ok);
  /* While a key is in flight the counts are not known, so only the total is shown: "Wrong 0" beside
     a question that has not been marked yet is the same lie as "0 of 0 correct". */
  const anyPending = pending.length > 0;

  const [filter, setFilter] = useState<'all' | 'wrong' | 'skipped' | 'unmarked' | 'right'>('all');
  const order = useMemo<Row[]>(() => {
    if (filter === 'wrong') return wrong;
    if (filter === 'skipped') return skipped;
    if (filter === 'unmarked') return unmarked;
    if (filter === 'right') return right;
    return [...wrong, ...skipped, ...unmarked, ...pending, ...right];
  }, [filter, wrong, skipped, unmarked, pending, right]);

  const [pos, setPos] = useState(0);
  useEffect(() => { setPos(0); }, [filter]);

  const stripRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const row = order[Math.min(pos, Math.max(0, order.length - 1))];

  // keep the current chip in view in the numbered strip
  useEffect(() => {
    const s = stripRef.current;
    if (!s) return;
    const el = s.querySelector('.rv-chip.cur') as HTMLElement | null;
    if (!el) return;
    const sr = s.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    s.scrollLeft += er.left - sr.left - sr.width / 2 + er.width / 2;
  }, [pos, filter]);

  const goTo = (n: number) => {
    setPos(Math.max(0, Math.min(order.length - 1, n)));
    const c = cardRef.current;
    if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: 'start' });
  };

  const tab = (key: 'all' | 'wrong' | 'skipped' | 'unmarked' | 'right', label: string, n: number) => (
    <button className={'rv-tab' + (filter === key ? ' on' : '')} onClick={() => setFilter(key)}>
      {label} <b>{n}</b>
    </button>
  );

  if (!rows.length) return null;

  return (
    <div className="card pad rv" ref={cardRef}>
      <div className="rv-head">
        <div>
          <h3 style={{ marginBottom: 4 }}>Review every question</h3>
        </div>
        <div className="rv-tabs">
          {tab('all', 'All', rows.length)}
          {!anyPending && (
            <>
              {tab('wrong', 'Wrong', wrong.length)}
              {tab('skipped', 'Skipped', skipped.length)}
              {tab('right', 'Correct', right.length)}
              {unmarked.length > 0 && tab('unmarked', 'Not marked', unmarked.length)}
            </>
          )}
        </div>
      </div>

      {order.length === 0 ? (
        <p className="note" style={{ marginTop: 14 }}>
          {filter === 'wrong'
            ? 'Nothing wrong in this attempt.'
            : filter === 'skipped'
              ? 'Nothing skipped in this attempt.'
              : filter === 'unmarked'
                ? 'Every question you answered was marked.'
                : 'Nothing correct in this attempt.'}
        </p>
      ) : (
        <>
          <div className="rv-nav">
            <button className="rv-step" onClick={() => goTo(pos - 1)} disabled={pos === 0} aria-label="Previous question">
              ‹ Prev
            </button>
            <span className="rv-count">
              Question&nbsp;<b>{pos + 1}</b>&nbsp;of {order.length}
              {row && <span className={'pill ' + (row.skipped ? 'a' : row.unknown ? 'a' : row.ok ? 'g' : 'r')} style={{ marginLeft: 10 }}>{row.pending ? 'Checking' : row.skipped ? 'Skipped' : row.unknown ? 'Not marked' : row.ok ? 'Correct' : 'Wrong'}</span>}
            </span>
            <button className="rv-step" onClick={() => goTo(pos + 1)} disabled={pos >= order.length - 1} aria-label="Next question">
              Next ›
            </button>
          </div>

          <div className="rv-strip" ref={stripRef}>
            {order.map((r, k) => (
              <button
                key={r.it.id}
                className={'rv-chip' + (k === pos ? ' cur' : '') + (r.skipped ? ' sk' : r.unknown ? ' sk' : r.ok ? ' ok' : ' bad')}
                onClick={() => goTo(k)}
                title={r.pending ? 'Checking' : r.skipped ? 'Skipped' : r.unknown ? 'Not marked' : r.ok ? 'Correct' : 'Wrong'}
              >
                {k + 1}
              </button>
            ))}
          </div>

          {row && <ReviewItem row={row} n={pos + 1} total={order.length} title={title} />}
        </>
      )}
    </div>
  );
}

function ReviewItem({ row, n, total, title }: { row: Row; n: number; total: number; title?: string }) {
  useItemKeys([row.it]);
  const { it, a, ok, skipped, unknown, pending } = row;
  const picks = pickedLabels(it, a);
  const bad = wrongPicks(it, a);
  const missed = missedKey(it, a);
  const key = it.correctIndices;

  const others = Object.keys(it.wrongExplanations)
    .map(Number)
    .filter((i) => !bad.includes(i))
    .filter((i) => (it.wrongExplanations[i] || '').trim())
    .sort((x, y) => x - y);

  return (
    <div className="rv-body">
      <div className={'rv-verdict ' + (skipped ? 'sk' : unknown ? 'sk' : ok ? 'ok' : 'bad')}>
        {pending ? (
          <b>This question is still being checked. The answer key has not come back yet.</b>
        ) : skipped && unknown ? (
          /* Blank and keyless: the candidate's act comes first, and the missing key is still said,
             because the row is not graded either. */
          <b>You left this question blank, and its answer key did not arrive. A blank scores as incorrect.</b>
        ) : unknown ? (
          <b>The answer key for this question did not arrive, so it is not marked. This is not your answer being marked wrong.</b>
        ) : skipped ? (
          <b>You left this question blank. A blank scores as incorrect.</b>
        ) : ok ? (
          <b>You answered this one correctly.</b>
        ) : skipped ? (
          <b>You left this question blank. A blank scores as incorrect.</b>
        ) : (
          <b>This one was wrong.</b>
        )}
        <div className="rv-verdict-rows">
          {!skipped && (
            <div className="rv-line">
              <span className="rv-tag you">Your answer</span>
              <span className="rv-val">{picks.join('  ·  ') || '—'}</span>
            </div>
          )}
          {!unknown && !pending && (
            <div className="rv-line">
              <span className="rv-tag key">Correct answer</span>
              <span className="rv-val">{correctLabels(it, a).join('  ·  ')}</span>
            </div>
          )}
        </div>
      </div>

      <ItemView item={it} answer={a} onChange={() => {}} mode="app" disabled reveal letters hideKeyNotice={unknown || pending} />

      {it.itemType === 'matrix' && !unknown && !pending && (
        <div className="rv-why">
          <section className="expl-block rv-rows">
            <h4>Row by row</h4>
            <ul>
              {matrixRows(it).map((r, k) => {
                const cols = matrixColumns(it);
                const mine = arr(a)[k];
                /* No key, no verdict: a row whose correct column never arrived is reported as
                   unchecked rather than marked wrong. */
                const known = Number.isFinite(r.correct);
                /* A cross is a verdict on an answer, and a row nobody answered has no answer: it
                   reads "not answered" and carries no mark. */
                const answered = Number.isFinite(mine) && mine >= 0;
                const good = known && answered && mine === r.correct;
                return (
                  <li key={k} className={known && answered ? (good ? 'ok' : 'bad') : ''}>
                    <span className="rv-row-label">{r.label}</span>
                    <span className="rv-row-pick">{!known
                      ? 'not checked: the key for this item did not arrive'
                      : !answered
                        ? `not answered · correct: ${cols[r.correct]}`
                        : `${good ? '✓' : '✗'} you: ${cols[mine] ?? 'blank'} · correct: ${cols[r.correct]}`}</span>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="expl-block expl-right">
            <h4>Why this is right</h4>
            <p>{it.explanationCorrect}</p>
          </section>
          {(it.rowNotes || []).length > 0 && (
            <section className="expl-block expl-wrong">
              <h4>Notes on the rows</h4>
              <ul>
                {(it.rowNotes || []).map((note, k) => (
                  <li key={k}><span className="expl-why">{note}</span></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {!ok && !unknown && !pending && it.itemType !== 'matrix' && (
        <div className="rv-why">
          {bad.some((i) => (it.wrongExplanations[i] || '').trim()) && (
            <section className="expl-block rv-wrong">
              <h4>{bad.length > 1 ? 'Why your choices are wrong' : 'Why your choice is wrong'}</h4>
              <ul>
                {bad.map((i) => (
                  <li key={i}>
                    <span className="expl-opt">{LETTER(i)}. {it.options[i]}</span>
                    <span className="expl-why">{it.wrongExplanations[i] || 'No explanation recorded for this option.'}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* This copy is for the wrong answer whose picks were all part of the key: something was
              left out, nothing was picked against the key. A blank has no pick at all, so it is not
              that case - the verdict above already says the question was left blank and the row
              under it names the correct answer. Before this guard a blank fell through to here and
              the screen said "Nothing you picked was wrong on its own" under a banner that had just
              said nothing was picked. */}
          {bad.length === 0 && !skipped && (
            <section className="expl-block rv-wrong">
              <h4>What went wrong</h4>
              <p>
                Nothing you picked was wrong on its own; the answer was still incomplete.{' '}
                {missed.length > 0 && <>You missed {missed.map((i) => `${LETTER(i)}. ${it.options[i]}`).join('; ')}.</>}
              </p>
            </section>
          )}
          <section className="expl-block expl-right">
            <h4>{key.length > 1 ? 'Why these are right' : 'Why this is right'}</h4>
            <p>{it.explanationCorrect}</p>
          </section>
        </div>
      )}

      {ok && !pending && it.itemType !== 'matrix' && (
        <div className="rv-why">
          <section className="expl-block expl-right">
            <h4>{key.length > 1 ? 'Why these are right' : 'Why this is right'}</h4>
            <p>{it.explanationCorrect}</p>
          </section>
        </div>
      )}

      {others.length > 0 && !pending && it.itemType !== 'matrix' && (
        <section className="expl-block expl-wrong rv-others">
          <h4>Why the other options are wrong</h4>
          <ul>
            {others.map((i) => (
              <li key={i}>
                <span className="expl-opt">{LETTER(i)}. {it.options[i]}</span>
                <span className="expl-why">{it.wrongExplanations[i]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {it.keyPoint && (
        <section className="expl-block expl-key">
          <h4>Key point</h4>
          <p>{it.keyPoint}</p>
        </section>
      )}

      {practiceCreditOf(it.id) || (it.sources || []).some((s: any) => String(s?.url || '').trim()) ? (
        <PracticeCredit id={it.id} />
      ) : (
        <InHouseNote />
      )}

      <p className="rv-foot">
        {title ? title + ' · ' : ''}Question {n} of {total} · {it.section.replace(/_/g, ' ')}
        {it.topic ? ' · ' + it.topic.replace(/_/g, ' ') : ''}
      </p>
    </div>
  );
}
