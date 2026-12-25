/**
 * Analytics: where the candidate stands, against the published blueprint.
 *
 * Everything on this screen is arithmetic over the answers the app holds (see progress.ts): the
 * account's copy when someone is signed in, this device's copy when nobody is. Which one it is has
 * to be said on the screen, because the two read the same and mean different things.
 * The readiness number is blueprint-weighted and discounted for coverage, so it cannot be moved
 * by ten lucky questions; the last card says exactly what it cannot know.
 *
 * The motion is the point of the screen as much as the numbers are: it is the same vocabulary as
 * the opening screen (something forms, holds, then stops), done with transform and opacity only,
 * measured on the built page, and skipped entirely for prefers-reduced-motion.
 */
import React, { useMemo } from 'react';
import type { Bank, Item } from './bank';
import { BANDS, computeAnalytics } from './analytics';
import type { Store } from './progress';
import { StartGateCard } from './StartGate';
import { progressSource, snapshotOf } from './progress';
import { CountUp, Gauge, GrowBar, MOTION, Reveal, Sweep, useInView, useReducedMotion } from './analytics-motion';
import './analytics.css';

type Go = (route: string, arg?: string) => void;

const pct = (v: number | null) => (v === null ? null : Math.round(v * 100));

export function Analytics({
  bank, store, go, startExam, account, pending, startGate, clearStartGate,
}: { bank: Bank; store: Store; go: Go; startExam: (items: Item[], title: string, minutes: number) => void; account?: boolean; pending?: boolean; startGate?: any; clearStartGate?: () => void }) {
  const track = store.track;
  const snap = useMemo(() => snapshotOf(store), [store]);
  const a = useMemo(() => computeAnalytics(snap, bank.items || [], track), [snap, bank.items, track]);

  const drillItems = useMemo(() => {
    const ids = new Set(a.weak.flatMap((w) => w.wrongIds));
    return (bank.items || []).filter((i) => ids.has(i.id)).slice(0, 30);
  }, [a.weak, bank.items]);

  const readinessLabel = track === 'gulf' ? 'SNLE readiness' : 'NCLEX readiness';
  /* The batches arrive after first paint. Before they do, every count derived from bank.items is a
     zero that means "not loaded", not "nothing answered", so the grid waits and says so. The row
     above it is always rendered at a fixed height, so the page never jumps when the bank lands. */
  const ready = (bank.items?.length || 0) > 0 && !pending;
  const empty = !a.hasData;

  return (
    <div className="ana">
      <header className="ana-head">
        <div>
          <p className="ana-eyebrow">Analytics</p>
          <h1>Where you stand</h1>
          <p className="ana-lede">
            Readiness against the {a.examName} blueprint, the areas costing you marks, and the honest limits of both.
          </p>
        </div>
        <p className="ana-where">
          <span className="ana-dot" aria-hidden="true" />
          {account ? 'On your account' : progressSource.label}
        </p>
      </header>

      {/* Always rendered, at a fixed height: it used to appear only once the bank had loaded,
          which moved everything below it by 138px on a phone. */}
      <Reveal className="ana-mist ana-card" delay={40} as="div">
        <button className="ana-mist-btn" onClick={() => go('mistakes')} disabled={!ready}>
          <span className="ana-mist-n">{ready ? a.mistakeCount : '—'}</span>
          <span className="ana-mist-copy">
            <b>
              {!ready
                ? 'Checking your answers'
                : a.mistakeCount === 0
                  ? 'Nothing to clear right now'
                  : a.mistakeCount === 1
                    ? 'item still to clear'
                    : 'items still to clear'}
            </b>
            <span>Every item you have got wrong on this track, ready to retry</span>
          </span>
          <span className="ana-mist-go">{ready && a.mistakeCount ? 'Drill them' : ''}</span>
        </button>
      </Reveal>

      {!ready ? (
        <div className="ana-card ana-card--wide ana-loading">
          <p className="ana-quiet">{account ? 'Reading your answers from your account…' : 'Reading your answers on this device…'}</p>
        </div>
      ) : (
      <section className="ana-grid">
        {/* ---------------------------------------------------------------- readiness */}
        <Reveal className="ana-card ana-card--readiness">
          <Sweep />
          <header className="ana-card-head">
            <p className="ana-eyebrow">{readinessLabel}</p>
            <span className="ana-pill ana-pill--teal">Blueprint-weighted</span>
          </header>
          <div className="ana-readiness">
            <Gauge value={a.readiness} label="readiness" empty={empty} />
            <div className="ana-readiness-side">
              {empty ? (
                <>
                  <p className="ana-band">{account ? 'No answers on your account yet' : 'No answers on this device yet'}</p>
                  <p className="ana-band-note">
                    The ring fills once you have answered in each area. Ten questions in an area starts it moving.
                  </p>
                  <button className="btn p ana-cta" onClick={() => go('practice', 'all')}>Answer your first ten</button>
                </>
              ) : (
                <>
                  <p className="ana-band">{a.band?.name}</p>
                  <p className="ana-band-note">
                    Band {a.band?.index} of {BANDS.length}
                    {a.nextBand ? ` · ${Math.max(0, a.nextBand.at - (a.readiness ?? 0))} points to the next band` : ' · top band'}
                  </p>
                  <div className="ana-band-track" aria-hidden="true">
                    <i style={{ transform: `scaleX(${a.readiness === null ? 0 : Math.min(1, a.readiness / 100)})` }} />
                    {BANDS.slice(1).map((b) => <u key={b.at} style={{ left: `${b.at}%` }} />)}
                  </div>
                  <dl className="ana-stats">
                    <div><dt>Answers</dt><dd><CountUp value={a.answered} /></dd></div>
                    <div><dt>Accuracy</dt><dd><CountUp value={pct(a.accuracy) ?? 0} suffix="%" /></dd></div>
                    <div><dt>Areas measured</dt><dd>{a.areasMeasured}<span className="ana-of">/{a.areas.length}</span></dd></div>
                  </dl>
                  <p className="ana-foot">
                    Each area is weighted by its share of the exam and discounted until you have answered a full exam's worth
                    of items in it, so a short lucky run cannot move this number.
                  </p>
                </>
              )}
            </div>
          </div>
        </Reveal>

        {/* ---------------------------------------------------------------- momentum */}
        <Reveal className="ana-card ana-card--momentum" delay={70}>
          <header className="ana-card-head">
            <p className="ana-eyebrow">Last 14 days</p>
            <span className="ana-pill">Streak <b>{a.streak}</b></span>
          </header>
          <Spark days={a.days} />
          <dl className="ana-stats ana-stats--row">
            <div><dt>In 14 days</dt><dd><CountUp value={a.last14} /></dd></div>
            <div><dt>Active days</dt><dd><CountUp value={a.activeDays} /></dd></div>
            <div><dt>Best day</dt><dd><CountUp value={a.bestDay} /></dd></div>
          </dl>
          <p className="ana-foot">
            {a.last14 === 0
              ? 'Nothing in the last two weeks. The bank is still here.'
              : `${a.perActiveDay} items on an average active day.`}
          </p>
        </Reveal>

        {/* ---------------------------------------------------------------- blueprint coverage */}
        <Reveal className="ana-card ana-card--wide" delay={40}>
          <Sweep />
          <header className="ana-card-head">
            <p className="ana-eyebrow">Blueprint coverage</p>
            <span className="ana-pill">Accuracy by area, with each area's share of the exam</span>
          </header>
          <ul className="ana-areas">
            {a.areas.map((area, i) => {
              const acc = pct(area.accuracy);
              const thin = area.seen > 0 && area.coverage < 0.999;
              return (
                <li key={area.id} className={'ana-area' + (thin ? ' is-thin' : '')}>
                  <div className="ana-area-top">
                    <span className="ana-area-name">{area.name}</span>
                    <span className="ana-area-nums">
                      {acc === null ? <b className="ana-none">no answers</b> : <b><CountUp value={acc} suffix="%" delay={i * 60} /></b>}
                      <em> · {area.weight}% of the exam</em>
                    </span>
                  </div>
                  <GrowBar value={area.accuracy ?? 0} tone={thin ? 'amber' : 'teal'} delay={i * 70} />
                  <p className="ana-area-note">
                    {area.seen === 0
                      ? `Not measured yet · ${area.target} items is one exam's worth`
                      : thin
                        ? `${area.seen} answered of ${area.target} that would count as full coverage, so it weighs ${Math.round(area.coverage * 100)}% of its share`
                        : `${area.seen} answered · full coverage`}
                  </p>
                </li>
              );
            })}
          </ul>
        </Reveal>

        {/* ---------------------------------------------------------------- weak topics */}
        <Reveal className="ana-card" delay={60}>
          <header className="ana-card-head">
            <p className="ana-eyebrow">Where the marks are going</p>
            <span className="ana-pill ana-pill--warn">Weakest topics</span>
          </header>
          {a.weak.length === 0 ? (
            <p className="ana-quiet">
              {empty
                ? 'Answer at least five questions in a topic and the ones that keep going wrong will be listed here.'
                : 'No topic has five or more answers with a wrong one yet. Nothing to single out.'}
            </p>
          ) : (
            <>
              <ul className="ana-weak">
                {a.weak.map((w, i) => (
                  <li key={w.topic}>
                    <span className="ana-weak-name">{w.name}</span>
                    <span className="ana-weak-num">{w.wrong} wrong of {w.seen}</span>
                    <GrowBar value={w.errorRate} tone="red" delay={i * 60} />
                  </li>
                ))}
              </ul>
              <button className="ana-link" disabled={!drillItems.length} onClick={() => startExam(drillItems, 'Weak topics drill', Math.max(10, Math.round(drillItems.length * 1.2)))}>
                Drill these {drillItems.length} items
              </button>
              <StartGateCard kind={startGate} onClear={clearStartGate} />
            </>
          )}
        </Reveal>

        {/* ---------------------------------------------------------------- mocks */}
        <Reveal className="ana-card" delay={90}>
          <header className="ana-card-head">
            <p className="ana-eyebrow">Mock exams</p>
            <span className="ana-pill">{a.mocks.count ? `${a.mocks.count} taken` : 'none yet'}</span>
          </header>
          {a.mocks.count === 0 ? (
            <p className="ana-quiet">
              A mock is the only thing here that sees you under a clock. Nothing has been sat on this track yet.
            </p>
          ) : (
            <>
              <div className="ana-mock-rows">
                {a.mocks.series.slice(-3).map((m, i) => (
                  <div className="ana-mock-row" key={m.at}>
                    <span>{new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                    <b><CountUp value={m.pct} suffix="%" delay={i * 80} /></b>
                  </div>
                ))}
              </div>
              <p className="ana-foot">
                Best {a.mocks.best}% · last {a.mocks.last}%.
                {a.mocks.count < 3 ? ' Two or three sittings is still a small sample.' : ''}
              </p>
            </>
          )}
          <button className="ana-link" onClick={() => go('mock')}>Take a mock exam</button>
        </Reveal>

        {/* ---------------------------------------------------------------- honesty */}
        <Reveal className="ana-card ana-card--wide ana-card--quiet" delay={40}>
          <header className="ana-card-head">
            <p className="ana-eyebrow">What this number can and cannot know</p>
          </header>
          <ul className="ana-caveats">
            <li>
              <b>It is computed from {a.answered ? `${a.answered} answer${a.answered === 1 ? '' : 's'}` : 'your answers'} {account ? 'saved to your account' : 'on this device'}.</b>{' '}
              {account
                ? 'Those are the same answers on every device you sign in on.'
                : 'Nothing is sent anywhere, and nothing follows you to another device yet.'}
            </li>
            <li>
              <b>It weights the areas the way the exam does</b> ({a.areas.map((x) => x.weight).join('/')}), and discounts an
              area until you have answered a full exam's worth of items in it.
            </li>
            <li>
              <b>It cannot know exam-day performance.</b>{' '}
              {track === 'gulf'
                ? 'No timer across 200 items, no stamina over two 120-minute parts, no paper like the real one.'
                : 'No adaptive routing, no five-hour session, no case studies under time.'}{' '}
              {a.mocks.count ? `Mock exams are the closer signal, and you have taken ${a.mocks.count}.` : 'A mock exam is the closer signal.'}
            </li>
            <li>
              <b>Every item counts the same.</b> A hard question and an easy one move this number equally, because the bank
              does not carry calibrated difficulty.
            </li>
          </ul>
        </Reveal>
      </section>
      )}
    </div>
  );
}

/** Fourteen days of activity. Bars grow once, in order, then stop. */
function Spark({ days }: { days: { key: string; label: string; n: number; isToday: boolean }[] }) {
  const reduced = useReducedMotion();
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  const max = Math.max(1, ...days.map((d) => d.n));
  return (
    <div className="ana-spark" ref={ref} aria-hidden="true">
      {days.map((d, i) => (
        <i key={d.key} className={d.isToday ? 'is-today' : ''}>
          <u
            style={{
              transform: `scaleY(${seen || reduced ? (d.n ? Math.max(0.08, d.n / max) : 0) : 0})`,
              transition: reduced ? 'none' : `transform ${MOTION.spark}ms ${MOTION.ease} ${i * 32}ms`,
            }}
          />
        </i>
      ))}
    </div>
  );
}
