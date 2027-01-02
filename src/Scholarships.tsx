import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle, IconArrowLeft, IconCalendarEvent, IconExternalLink, IconRefresh, IconSchool, IconSearch, IconX,
} from '@tabler/icons-react';
import {
  CLOSE_DAYS, Deadline, Eligible, Entry, FUNDING, Funding, LEVELS, Level, ScholarshipsState, counts, daysUntil,
  eligibleLabel, fmtDate, fmtStamp, fundingLabel, levelLabel, loadScholarships, stated, usableIn,
} from './scholarships';
import { Empty } from './Empty';
import { LinkCheck } from './LinkCheck';
import { englishOnly } from './english';

/** the requirement line names what the rows on screen actually ask for: a bachelor's row asks for a
    secondary-school certificate, a master's or PhD row asks for a completed degree, and a row whose
    page states no minimum is counted apart rather than folded into either group */
const stageLine = (c: ReturnType<typeof counts>, level: Level | 'all'): string[] => {
  const bits = [`${c.openToStudents} open to students`];
  if (level !== 'masters' && level !== 'phd') bits.push(`${c.secondaryCert} need a secondary-school certificate`);
  if (level !== 'bachelor') bits.push(`${c.needsDegree} need a completed degree`);
  bits.push(`${c.noStatedMinimum} the page does not state a minimum`);
  return bits;
};

/** the collector's three types, each with its own words; an unknown type renders no tag at all */
const TYPE_LABEL: Record<string, string> = {
  scholarship_scheme: 'Scholarship scheme',
  masters_programme: "Master's programme",
  phd_programme: 'PhD programme',
};
const typeLabel = (e: Entry) => TYPE_LABEL[e.type] || '';
const DASH = '—';

function DeadlineChip({ deadline }: { deadline: Deadline }) {
  if (deadline.kind === 'date') {
    const d = daysUntil(deadline.iso);
    const close = d !== null && d >= 0 && d <= CLOSE_DAYS;
    const past = d !== null && d < 0;
    return (
      <span className={'sch-dead' + (past ? ' past' : close ? ' close' : '')}>
        <IconCalendarEvent size={14} stroke={1.9} />
        <span>
          {past ? 'Closed ' : 'Deadline '}
          {fmtDate(deadline.iso)}
          {d !== null && !past && d >= 0 && ` · ${d} ${d === 1 ? 'day' : 'days'} left`}
        </span>
      </span>
    );
  }
  if (deadline.kind === 'none') {
    return (
      <span className="sch-dead none">
        <IconCalendarEvent size={14} stroke={1.9} />
        Deadline not stated on the page
      </span>
    );
  }
  return (
    <span className="sch-dead text">
      <IconCalendarEvent size={14} stroke={1.9} />
      {deadline.text}
    </span>
  );
}

function FundingBadge({ funding }: { funding: Funding }) {
  return <span className={`fund-badge ${funding}`}>{fundingLabel(funding)}</span>;
}

/**
 * Funding is the primary badge and is the only one that ever fills solid. The Egyptian-applicant
 * check is always an outlined pill with a mark, so the two never read as the same thing.
 */
function EligibleBadge({ eligible }: { eligible: Eligible }) {
  const mark = eligible === 'yes' ? '✓' : eligible === 'conditional' ? '!' : '×';
  return (
    <span className={`elig-badge ${eligible}`}>
      <i aria-hidden="true">{mark}</i>
      {eligibleLabel(eligible)}
    </span>
  );
}

function Card({ entry, onOpen }: { entry: Entry; onOpen: () => void }) {
  return (
    <button className="sch-card" onClick={onOpen}>
      <div className="sch-card-top">
        <h3>{englishOnly(entry.name, 'parenthetical')}</h3>
        <FundingBadge funding={entry.funding} />
      </div>
      <div className="sch-card-line">
        <span className="sch-where">{entry.country}{entry.city ? ` · ${entry.city}` : ''}</span>
        <span className="tag level">{levelLabel(entry.level)}</span>
      </div>
      <div className="sch-card-badges">
        <EligibleBadge eligible={entry.eligible} />
      </div>
      <DeadlineChip deadline={entry.deadline} />
      {/* A date the page has not been re-read for is not a date we can vouch for. The card says so
          where the reader sees the date, in the same words the detail uses, and only on the rows
          that are actually in that state - a caveat on every card would stop meaning anything. */}
      {entry.stale && entry.deadline.kind === 'date' && (
        <span className="sch-dead-note">
          Not re-read since {fmtDate(entry.lastChecked)}, so the deadline is unconfirmed.
        </span>
      )}
    </button>
  );
}

/** a fact the page did not state shows a quiet dash, never an empty box */
function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  const v = stated(value);
  return (
    <div className={'sch-fact' + (wide ? ' wide' : '')}>
      <h4>{label}</h4>
      {v ? <p>{v}</p> : <p className="sch-dash" aria-label="Not stated on the page">{DASH}</p>}
    </div>
  );
}

function Detail({ entry, onBack }: { entry: Entry; onBack: () => void }) {
  const applyUrl = entry.applyUrl || entry.url;
  const infoUrl = entry.infoUrl;
  const differentInfo = infoUrl && infoUrl !== applyUrl;
  /* A page that answered 404 or 410 has gone rather than refused: the card keeps the date it
     stated and stops offering the link, because a reader sent to a dead page learns nothing. Only
     the link that is known dead is dropped; a second, different link stays. */
  const goneUrl = entry.linkState === 'dead' ? entry.linkDeadUrl : '';
  const primaryGone = !!goneUrl && applyUrl === goneUrl;
  const infoGone = !!goneUrl && infoUrl === goneUrl;
  return (
    <section className="sch-detail">
      <button className="jobs-back" onClick={onBack}><IconArrowLeft size={16} stroke={2} />All scholarships</button>

      <div className="sch-badges">
        <FundingBadge funding={entry.funding} />
        <EligibleBadge eligible={entry.eligible} />
        <span className="tag level">{levelLabel(entry.level)}</span>
        {typeLabel(entry) && <span className="tag">{typeLabel(entry)}</span>}
      </div>
      <h1>{englishOnly(entry.name, 'parenthetical')}</h1>
      <p className="sub sch-detail-sub">{englishOnly(entry.institution) || entry.country}</p>

      <div className="sch-facts">
        <div className="sch-fact wide">
          <h4>What it covers</h4>
          {stated(entry.covers) ? <p>{entry.covers}</p> : <p className="sch-dash">{DASH}</p>}
        </div>
        <div className="sch-fact wide">
          <h4>Funding amount</h4>
          {stated(entry.fundingAmount)
            ? <p className="sch-amount">{entry.fundingAmount}</p>
            : <p className="sch-dash">{DASH}</p>}
        </div>
        <div className="sch-fact">
          <h4>Minimum grade the funder publishes</h4>
          {/* an empty one is not "no minimum": it means the funder publishes none, and the two
              claims are different, so the dash carries its own words rather than the usual blank */}
          {stated(entry.minGrade)
            ? <p>{stated(entry.minGrade)}</p>
            : <p className="sch-dash">Not published on the page</p>}
        </div>

        {stated(entry.barQuote) && (
          <div className="sch-fact wide">
            <h4>What the funder's page requires</h4>
            <p>{stated(entry.barQuote)}</p>
          </div>
        )}
        <div className="sch-fact wide">
          <h4>Who can apply</h4>
          {stated(entry.eligibility) ? <p>{entry.eligibility}</p> : <p className="sch-dash">{DASH}</p>}
          {entry.stageQuote && <p className="sch-dead-note">The page states: {entry.stageQuote}</p>}
          {!entry.stageQuote && entry.stageState === 'none_stated' && (
            <p className="sch-dead-note">No minimum stated on the page.</p>
          )}
        </div>
        <div className="sch-fact wide sch-elig-card">
          <h4>Egyptian-applicant check</h4>
          <div className="sch-elig-line"><EligibleBadge eligible={entry.eligible} /></div>
        </div>

        <Fact label="University" value={englishOnly(entry.institution)} />
        <Fact label="Country and city" value={[entry.country, entry.city].filter(Boolean).join(' · ')} />
        <Fact label="Level" value={levelLabel(entry.level)} />
        {/* the file's own field, as given: three entries are health sciences, not nursing proper */}
        <Fact label="Field of study" value={entry.field} wide />
        <Fact label="Duration" value={entry.duration} />
        <Fact label="How to apply" value={entry.howToApply} wide />
        <div className="sch-fact">
          <h4>Deadline</h4>
          <DeadlineChip deadline={entry.deadline} />
          {entry.deadline.kind === 'date' && entry.deadline.note && (
            <p className="sch-dead-note">The page adds: {entry.deadline.note}</p>
          )}
          {entry.stale && (
            <p className="sch-dead-note">
              Not re-read since {fmtDate(entry.lastChecked)}, so the deadline is unconfirmed.
            </p>
          )}
        </div>
        <Fact label="Language of instruction" value={entry.language} />
      </div>

      {primaryGone && (
        <p className="sch-gone">
          <b>The funder's page no longer exists.</b> The deadline above is the last one it stated
          {entry.lastChecked ? `, when the page was read on ${fmtDate(entry.lastChecked)}` : ''}.
        </p>
      )}

      <div className="sch-actions">
        {!primaryGone && (
          <a className="btn p" href={applyUrl} target="_blank" rel="noopener noreferrer">
            Open the official page <IconExternalLink size={16} stroke={2} />
          </a>
        )}
        {differentInfo && !infoGone && (
          <a className="btn s" href={infoUrl} target="_blank" rel="noopener noreferrer">
            More on the official site <IconExternalLink size={15} stroke={2} />
          </a>
        )}
        {entry.lastChecked && (
          <span className="sch-checked">
            {entry.stale
              ? `Page last read ${fmtDate(entry.lastChecked)}${entry.staleDays !== null ? `, ${entry.staleDays} days ago` : ''}${entry.checkNote ? ': ' + entry.checkNote : ''}`
              : `Page checked ${fmtDate(entry.lastChecked)}`}
          </span>
        )}
      </div>
    </section>
  );
}

export function Scholarships() {
  const [state, setState] = useState<ScholarshipsState>({ kind: 'loading' });
  const [level, setLevel] = useState<'all' | Level>('all');
  const [funding, setFunding] = useState<'all' | Funding>('all');
  const [group, setGroup] = useState<'funding' | 'country'>('funding');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    setState({ kind: 'loading' });
    loadScholarships().then(setState);
  }, []);
  useEffect(() => { load(); }, [load]);

  const entries = state.kind === 'ok' ? state.feed.entries : [];
  const c = counts(entries);
  const needle = q.trim().toLowerCase();

  const searched = useMemo(
    () => entries.filter((e) => !needle || `${e.name} ${e.institution} ${e.country} ${e.city} ${e.field} ${e.levelRaw}`.toLowerCase().includes(needle)),
    [entries, needle],
  );

  // counts on each pill follow the other active filters, so a count never promises entries the
  // list below it will not show
  // A count of awards means awards a person can apply to today. Every pill counts open rows only, and
  // where closed rows exist the same pill shows the total beside it, so one control can never mean two
  // different numbers depending on which other control was read last.
  const tally = (list: Entry[], keep: (e: Entry) => boolean) => {
    const all = list.filter(keep);
    return { open: all.filter((e) => !e.closed).length, total: all.length };
  };
  // A chip carries one number: how many rows that group holds. It deliberately does not carry a
  // count of what is open, because "open" already means two things on this page - open to Egyptians
  // (nationality) and open for applications (the window) - and a bare number under that word reads
  // as a contradiction against the count line above it. The line owns the window count.
  const levelCounts = useMemo(() => {
    const byFunding = (e: Entry) => funding === 'all' || e.funding === funding;
    return {
      all: tally(searched, byFunding),
      bachelor: tally(searched, (e) => e.level === 'bachelor' && byFunding(e)),
      masters: tally(searched, (e) => e.level === 'masters' && byFunding(e)),
      phd: tally(searched, (e) => e.level === 'phd' && byFunding(e)),
    };
  }, [searched, funding]);

  const fundingCounts = useMemo(() => {
    const byLevel = (e: Entry) => level === 'all' || e.level === level;
    return {
      all: tally(searched, byLevel),
      full: tally(searched, (e) => e.funding === 'full' && byLevel(e)),
      partial: tally(searched, (e) => e.funding === 'partial' && byLevel(e)),
      none: tally(searched, (e) => e.funding === 'none' && byLevel(e)),
    };
  }, [searched, level]);

  const matched = useMemo(
    () => searched.filter((e) => (level === 'all' || e.level === level) && (funding === 'all' || e.funding === funding)),
    [searched, level, funding],
  );

  // A row whose published window has run is not a live row, so it leaves the funding and country
  // groups and sits in one closed group at the end, counted apart. The number in each open group
  // is therefore a number of open awards, and the closed count is never folded into it.
  const openMatched = useMemo(() => matched.filter((e) => !e.closed), [matched]);
  const closedMatched = useMemo(() => matched.filter((e) => e.closed), [matched]);
  // Window states, read from the feed's window_state. One award can be two listings - Stipendium
  // Hungaricum is a bachelor listing and a masters listing of the same programme - so these are
  // LISTING counts over the rows the current filters show: the Bachelor view counts that programme
  // once and the whole feed counts it twice, and the two numbers must never be mixed in one figure.
  const windowCounts = useMemo(() => {
    const byState = (state: string) => matched.filter((e) => e.windowState === state).length;
    return {
      open: byState('open'),
      closed: byState('closed'),
      noWindow: byState('no_window_published'),
      unverified: byState('dates_not_verified'),
      openNoCutoff: matched.filter((e) => e.windowState === 'open' && e.barKind === 'none_stated').length,
    };
  }, [matched]);
  const matchedCounts = counts(matched);
  const matchedStage = counts(matched);

  const byFunding = useMemo(
    () => FUNDING.map((f) => ({ ...f, rows: openMatched.filter((e) => e.funding === f.key) })),
    [openMatched],
  );

  const byCountry = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of openMatched) {
      const list = map.get(e.country) || [];
      list.push(e);
      map.set(e.country, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [matched]);

  const open = openId ? entries.find((e) => e.id === openId) || null : null;
  const stamp = state.kind === 'ok' ? fmtStamp(state.feed.generatedAt) || 'an undated file' : '';
  // the file names the run that wrote it, and the scheduled sweep writes its own workflow name,
  // which is not one fixed string. So the page flags the case it can name plainly - a run by an
  // agent, or a file that names no run at all - rather than guessing at the sweep's name
  const sweepBy = state.kind === 'ok' ? (state.feed.sweepBy || '').trim() : '';
  const sweepByAgent = state.kind === 'ok' && (!sweepBy || /agent/i.test(sweepBy));
  const heldOut = state.kind === 'ok' ? state.feed.heldOutUnfunded : 0;
  const filtered = level !== 'all' || funding !== 'all' || Boolean(needle);

  if (state.kind === 'loading') {
    /* the skeleton is the shape of what is coming: the filter row, then the
       cards, at the heights the real ones have, so the page never jumps */
    return (
      <>
        <div className="ui-head">
          <h1 className="ui-title">Scholarships &amp; Masters</h1>
          <p className="ui-lede">Nursing scholarships, master&rsquo;s programmes and PhD funding, from the pages the collector checks.</p>
        </div>
        <div className="ui-skel-card" aria-hidden="true">
          <span className="ui-skel ui-skel-line ui-skel-line--short" />
          <span className="ui-skel ui-skel-line" />
        </div>
        <div className="sch-list" aria-hidden="true" style={{ marginTop: 'var(--sp-3)' }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ui-skel-card">
              <span className="ui-skel ui-skel-line ui-skel-line--title" />
              <span className="ui-skel ui-skel-line" />
              <span className="ui-skel ui-skel-line ui-skel-line--short" />
            </div>
          ))}
        </div>
        <p className="ui-note" role="status">Reading today&rsquo;s file.</p>
      </>
    );
  }

  if (state.kind === 'missing' || state.kind === 'error') {
    const missing = state.kind === 'missing';
    return (
      <>
        <div className="ui-head">
          <h1 className="ui-title">Scholarships &amp; Masters</h1>
          <p className="ui-lede">Nursing scholarships, master&rsquo;s programmes and PhD funding, from the pages the collector checks.</p>
        </div>
        <Empty
          kind="down"
          title={missing ? 'The scholarships list is not published yet' : 'The scholarships list could not be read'}
          body={
            missing
              ? 'The file the site reads for funding has not been published. Nothing is missing from the page that should be here; there is nothing to list today.'
              : 'The file is there but it did not load. One retry is worth trying; if it fails again the feed needs a fix on our side.'
          }
          actions={<button className="btn s" onClick={load}><IconRefresh size={16} stroke={2} />Try again</button>}
        />
      </>
    );
  }

  if (open) return <Detail entry={open} onBack={() => setOpenId(null)} />;

  return (
    <>
      <div className="ui-head">
        <h1 className="ui-title">Scholarships &amp; Masters</h1>
        <p className="ui-lede">Nursing scholarships, master&rsquo;s programmes and PhD funding, in every country the file covers.</p>
      </div>

      <div className="jobs-meta">
        <span className="tag teal">{stamp ? `Updated ${stamp}${sweepByAgent ? ' · not the daily sweep' : ''}` : 'No timestamp in the file'}</span>
        <LinkCheck feed="scholarships" one="entry" many="entries" />
        {heldOut > 0 && (
          <span className="sch-held">{heldOut} unfunded {heldOut === 1 ? 'award is' : 'awards are'} held out of this list</span>
        )}
        <span>
          {filtered ? `${matched.length} of ${c.all} entries` : `${c.all} ${c.all === 1 ? 'entry' : 'entries'}`} · {matchedCounts.yes} open to Egyptians ·{' '}
          {matchedCounts.conditional} with conditions · {matchedCounts.blocked} closed to Egyptians
          {matchedCounts.unverified > 0 && <> · {matchedCounts.unverified} unverified</>}
          {matchedCounts.stale > 0 && <> · {matchedCounts.stale} not re-read in 7 days</>}
          {closedMatched.length > 0 && <> · {closedMatched.length} closed</>}
          {/* Two counts, two different questions: "open to Egyptians" earlier in this line is
              nationality eligibility, and the window states here are whether applications are being
              accepted today. A row can be open to Egyptians and closed for applications, or the
              reverse. They are never merged into one number, and the words are kept different on
              purpose so a reader cannot read the two as disagreeing. */}
          <> · {windowCounts.open === 0 ? 'none confirmed open for applications' : `${windowCounts.open} confirmed open for applications`}</>
          {/* Two different sentences, two different owners: a funder who publishes no window is a fact
              about them, and a row we have not verified is a fact about us. The stronger claim is only
              reachable from a row that carries the date its page was read, so an unchecked row falls
              to the second sentence rather than the first. */}
          {windowCounts.noWindow > 0 && <> · {windowCounts.noWindow} whose funder publishes no application window</>}
          {windowCounts.unverified > 0 && <> · {windowCounts.unverified} with application dates not verified</>}
          {windowCounts.open > 0 && <> · {windowCounts.openNoCutoff} of those open with no award-wide grade cutoff</>}
        </span>
        <span>
          {stageLine(matchedStage, level).join(' · ')}
          {matchedStage.stageUnchecked > 0 && <> · {matchedStage.stageUnchecked} not checked</>}
        </span>
      </div>

      <div className="fund-row" role="group" aria-label="Level">
        <button className={'fund-pill level' + (level === 'all' ? ' on' : '')} onClick={() => setLevel('all')}>
          All levels <b>{levelCounts.all.total}</b>
        </button>
        {LEVELS.map((l) => (
          <button
            key={l.key}
            className={'fund-pill level' + (level === l.key ? ' on' : '')}
            onClick={() => setLevel(l.key)}
          >
            {l.label} <b>{levelCounts[l.key].total}</b>
          </button>
        ))}
      </div>

      <div className="fund-row" role="group" aria-label="Funding">
        <button className={'fund-pill' + (funding === 'all' ? ' on' : '')} onClick={() => setFunding('all')}>
          All funding <b>{fundingCounts.all.total}</b>
        </button>
        {FUNDING.map((f) => (
          <button
            key={f.key}
            className={`fund-pill ${f.key}` + (funding === f.key ? ' on' : '')}
            onClick={() => setFunding(f.key)}
          >
            {f.label} <b>{fundingCounts[f.key].total}</b>
          </button>
        ))}
      </div>

      <div className="sch-tools">
        <label className="jobs-field jobs-field-kw">
          <IconSearch size={16} stroke={1.9} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a scholarship, university or country"
            aria-label="Search scholarships"
          />
          {q && <button className="jobs-clear" onClick={() => setQ('')} aria-label="Clear search"><IconX size={14} stroke={2.2} /></button>}
        </label>
        <div className="sch-group" role="group" aria-label="Group by">
          <span>Group by</span>
          <button className={group === 'funding' ? 'on' : ''} onClick={() => setGroup('funding')}>Funding</button>
          <button className={group === 'country' ? 'on' : ''} onClick={() => setGroup('country')}>Country</button>
        </div>
      </div>

      {filtered && (
        <p className="jobs-count">
          {`${matched.length} of ${c.all} ${matched.length === 1 ? 'entry matches' : 'entries match'}`}
          <button className="jobs-clear-all" onClick={() => { setLevel('all'); setFunding('all'); setQ(''); }}>Clear filters</button>
        </p>
      )}

      {matched.length === 0 && (
        <Empty
          inline={filtered}
          kind={filtered ? 'match' : 'list'}
          title={filtered ? 'Nothing in the file matches' : 'Nothing listed here today'}
          body={
            filtered
              ? `The file has ${c.all} ${c.all === 1 ? 'entry' : 'entries'}; every one of them is hidden by the filters you have on.`
              : 'The funding file loaded and it is empty right now. It is refreshed through the day, so this is the current state rather than a broken page.'
          }
          actions={
            <button className="btn s" onClick={() => { setLevel('all'); setFunding('all'); setQ(''); }}>
              {filtered ? 'Show every entry' : 'Check again'}
            </button>
          }
        />
      )}

      {group === 'funding' && byFunding.map((f) => f.rows.length > 0 && (
        <section key={f.key} className="sch-group-sec">
          {/* The badge counts the rows in this group, which are the ones not marked closed: a closed
              row lives in the Closed section below. The funding chips above count every row with
              that funding, closed or not, so a bare label here would put two numbers under one word -
              29 on the chip, 26 on the header - and read as a contradiction. "Not closed" is the rule
              the grouping actually applies, so the header states the rule and claims nothing about a
              window: only 2 of these 42 rows have a machine-confirmed open window, and the count line
              above is where that truth belongs. */}
          <h2 className={'sch-h fund-' + f.key}>{f.label} · not closed <span>{f.rows.length}</span></h2>
          <div className="sch-list">
            {f.rows.map((e) => <Card key={e.id} entry={e} onOpen={() => setOpenId(e.id)} />)}
          </div>
        </section>
      ))}

      {closedMatched.length > 0 && (
        <section className="sch-group-sec sch-closed-sec">
          <h2 className="sch-h">Closed <span>{closedMatched.length}</span></h2>
          <p className="sch-closed-note">The window this page publishes has run. The date on each row is the one that closed it, and the page prints the next window when the funder does.</p>
          <div className="sch-list">
            {closedMatched.map((e) => <Card key={e.id} entry={e} onOpen={() => setOpenId(e.id)} />)}
          </div>
        </section>
      )}

      {group === 'country' && byCountry.map(([country, rows]) => (
        <section key={country} className="sch-group-sec">
          <h2 className="sch-h">{country} <span>{rows.length}</span></h2>
          <div className="sch-list">
            {rows.map((e) => <Card key={e.id} entry={e} onOpen={() => setOpenId(e.id)} />)}
          </div>
        </section>
      ))}

    </>
  );
}
