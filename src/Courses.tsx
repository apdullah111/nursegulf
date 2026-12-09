import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconArrowLeft, IconCalendarEvent, IconClock, IconExternalLink, IconRefresh, IconSearch, IconX,
} from '@tabler/icons-react';
import {
  Course, DASH, EventItem, Loaded, seedCourses, seedEvents, seedDiplomas, byPrestige, cardIssuer, dateRange, feeChip, fmtDay, fmtStamp, issuerName, levelLabel,
  loadCourses, loadDiplomas, loadEvents, stated,
} from './courses';
import { Empty, feedEmptyCopy } from './Empty';

type Part = 'courses' | 'events' | 'diplomas';

/** Which parts have a feed file behind them at all. A tab follows the supply, not the row count:
    a failed load keeps its tab, an absent feed does not get one. */
const FEED_PUBLISHED: Record<Part, boolean> = { courses: true, diplomas: false, events: true };

const ON = 'Online';

/** a fact the file did not carry shows a quiet dash */
function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  const v = stated(value);
  return (
    <div className={'sch-fact' + (wide ? ' wide' : '')}>
      <h4>{label}</h4>
      {v ? <p>{v}</p> : <p className="sch-dash" aria-label="Not stated in the file">{DASH}</p>}
    </div>
  );
}

/** duration and certificate, the two things a course card has to say */
const keyLineOf = (c: Course) => [c.duration, c.certificate].filter(Boolean).join(' · ');


/** The row says its own price. Free is the only value worth a chip; anything else
    keeps the file's own words, shortened, so a paid course cannot be shown as free. */
function costTag(cost: string) {
  const c = (cost || '').trim();
  if (!c) return '';
  if (/^free\b/i.test(c)) return 'Free';
  return c.length <= 24 ? c : '';
}

function CourseCard({ course, onOpen }: { course: Course; onOpen: () => void }) {
  const keyLine = keyLineOf(course);
  const issuer = cardIssuer(course);
  return (
    <button className="sch-card" data-browse onClick={onOpen}>
      <div className="sch-card-top">
        <h3>{course.title}</h3>
        <span className="tag level">{levelLabel(course.level) || 'Course'}</span>
      </div>
      <div className="sch-card-line">
        <span className="sch-where">{course.provider}</span>
        <span className="tag level">{course.online ? ON : course.country || ON}</span>
        {costTag(course.cost) && <span className="tag pay">{costTag(course.cost)}</span>}
      </div>
      {keyLine && (
        <span className="sch-dead text plain">
          <IconClock size={14} stroke={1.9} />
          <span className="sch-key">{keyLine}</span>
        </span>
      )}
      {issuer && <p className="sch-issuer">Issued by {issuer}</p>}
    </button>
  );
}

function EventCard({ event, onOpen }: { event: EventItem; onOpen: () => void }) {
  const when = dateRange(event.starts, event.ends) || event.dateText;
  const place = event.city ? `${event.country} · ${event.city}` : event.country;
  return (
    <button className="sch-card" data-browse onClick={onOpen}>
      <div className="sch-card-top">
        <h3>{event.title}</h3>
        <span className="tag level">{event.mode === 'online' ? ON : 'In person'}</span>
      </div>
      <div className="sch-card-line">
        <span className="sch-where">{event.organiser}</span>
        {place && <span className="tag level">{place}</span>}
      </div>
      {event.fee && (
        <div className="sch-card-badges">
          <span className="tag fee">{feeChip(event.fee)}</span>
        </div>
      )}
      <span className="sch-dead date"><IconCalendarEvent size={14} stroke={1.9} />{when || DASH}</span>
    </button>
  );
}

function CourseDetail({ course, kind, onBack }: { course: Course; kind: 'course' | 'diploma'; onBack: () => void }) {
  return (
    <section className="sch-detail" data-browse>
      <button className="jobs-back" data-browse onClick={onBack}>
        <IconArrowLeft size={16} stroke={2} />{kind === 'diploma' ? 'All diplomas' : 'All courses'}
      </button>
      <div className="sch-badges">
        <span className="tag level">{levelLabel(course.level) || (kind === 'diploma' ? 'Diploma' : 'Course')}</span>
        {course.certificateFree && <span className="elig-badge yes"><i aria-hidden="true">✓</i>Free certificate</span>}
        <span className="tag level">{course.online ? ON : course.country || ON}</span>
      </div>
      <h1>{course.title}</h1>
      <p className="sub sch-detail-sub">{course.provider}</p>

      <div className="sch-facts">
        <Fact label="What it covers" value={course.covers} wide />
        <Fact label="Duration" value={course.duration} />
        <Fact label="Certificate" value={course.certificate} />
        <Fact label="Certificate issued by" value={issuerName(course.accreditedBy)} />
        {kind === 'diploma' && stated(course.awardedBy) && <Fact label="Awarded by" value={issuerName(course.awardedBy)} wide />}
        <Fact label="Cost" value={course.cost} />
        <Fact label="Who it is for" value={course.whoCanApply} wide />
        <Fact label="Language" value={course.language} />
        <Fact label="Country" value={course.online ? ON : course.country} />
      </div>

      <div className="sch-actions">
        <a className="btn p" href={course.url} target="_blank" rel="noopener noreferrer">
          {kind === 'diploma' ? 'Open the diploma page' : 'Open the course page'} <IconExternalLink size={16} stroke={2} />
        </a>
        {course.lastChecked && <span className="sch-checked">Checked {fmtDay(course.lastChecked)}</span>}
      </div>
    </section>
  );
}

function EventDetail({ event, onBack }: { event: EventItem; onBack: () => void }) {
  return (
    <section className="sch-detail" data-browse>
      <button className="jobs-back" data-browse onClick={onBack}><IconArrowLeft size={16} stroke={2} />All events</button>
      <div className="sch-badges">
        <span className="tag level">{event.mode === 'online' ? ON : 'In person'}</span>
        <span className="tag level">{event.city ? `${event.country} · ${event.city}` : event.country || ON}</span>
      </div>
      <h1>{event.title}</h1>
      <p className="sub sch-detail-sub">{event.organiser}</p>

      <div className="sch-facts">
        <Fact label="Dates" value={dateRange(event.starts, event.ends) || event.dateText} />
        <Fact label="Format" value={event.mode === 'online' ? ON : 'In person'} />
        <Fact label="Country" value={event.country} />
        <Fact label="City" value={event.city} />
        <Fact label="Language" value={event.language} />
        <Fact label="Fee" value={event.fee} />
      </div>

      <div className="sch-actions">
        <a className="btn p" href={event.url} target="_blank" rel="noopener noreferrer">
          Open the event page <IconExternalLink size={16} stroke={2} />
        </a>
        {event.lastChecked && <span className="sch-checked">Checked {fmtDay(event.lastChecked)}</span>}
      </div>
    </section>
  );
}


function useFeed<T>(loader: () => Promise<Loaded<T>>, seed?: () => Loaded<T> | null) {
  /* Seeded, not fetched: a page that shipped its feed gets the same rows on the first render that
     the server rendered, which is what keeps the two in step. */
  const [state, setState] = useState<Loaded<T>>(() => seed?.() ?? { kind: 'ok', rows: [], generatedAt: null });
  const load = useCallback(() => { loader().then(setState); }, [loader]);
  useEffect(() => { load(); }, [load]);
  return [state, load] as const;
}

const TITLES: Record<Part, string> = {
  courses: 'Courses & certificates',
  diplomas: 'Professional diplomas',
  events: 'Events & conferences',
};

const WHAT: Record<Part, string> = {
  courses: 'course',
  diplomas: 'diploma',
  events: 'event',
};

const SUBS: Record<Part, string> = {
  courses: 'Courses from accredited US nursing education providers, in English. The price is on each row, and the certificate comes from the provider.',
  diplomas: 'Free accredited nursing diplomas. The certificate comes from the provider.',
  events: 'Nursing conferences and events, in person and online.',
};

/** The sentence follows the feed, so it cannot promise a distinction the list does not
    show: every row free reads as one thing, anything else reads as the neutral line. */
function coursesSub(feed: Loaded<Course>) {
  const rows = feed.kind === 'ok' ? feed.rows : [];
  const allFree = rows.length > 0 && rows.every((c) => /^free\b/i.test((c.cost || '').trim()));
  return allFree
    ? 'Courses from accredited US nursing education providers, in English. Every course here is free, and the certificate comes from the provider.'
    : 'Courses from accredited US nursing education providers, in English. The price is on each row, and the certificate comes from the provider.';
}

export function Courses({ part, onPart }: { part: Part; onPart: (p: Part) => void }) {
  const [courses, reloadCourses] = useFeed(loadCourses, seedCourses);
  const [diplomas, reloadDiplomas] = useFeed(loadDiplomas, seedDiplomas);
  const [events, reloadEvents] = useFeed(loadEvents, seedEvents);
  const [openId, setOpenId] = useState<string | null>(null);

  const [level, setLevel] = useState('all');
  const [place, setPlace] = useState('all');
  const [language, setLanguage] = useState('all');
  const [mode, setMode] = useState('all');
  const [country, setCountry] = useState('all');
  const [q, setQ] = useState('');

  useEffect(() => { setOpenId(null); setQ(''); setLevel('all'); setPlace('all'); setLanguage('all'); setMode('all'); setCountry('all'); }, [part]);

  const courseRows = courses.kind === 'ok' ? courses.rows : [];
  const diplomaRows = diplomas.kind === 'ok' ? diplomas.rows : [];
  const eventRows = events.kind === 'ok' ? events.rows : [];

  /** courses and diplomas share one card, one detail and one set of filters */
  const rows: Course[] = useMemo(
    () => [...(part === 'diplomas' ? diplomaRows : courseRows)].sort(byPrestige),
    [part, diplomaRows, courseRows],
  );
  const isEvents = part === 'events';
  const total = isEvents ? eventRows.length : rows.length;

  const levels = useMemo(() => Array.from(new Set(rows.map((c) => c.level).filter(Boolean))), [rows]);
  /** every country in the file, plus Online when any row is online: a row can be both */
  const places = useMemo(() => {
    const set = new Set<string>();
    for (const c of rows) if (c.country) set.add(c.country);
    const named = Array.from(set).sort((a, b) => a.localeCompare(b));
    return rows.some((c) => c.online) ? [ON, ...named] : named;
  }, [rows]);
  const languages = useMemo(
    () => Array.from(new Set(rows.map((c) => c.language).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [rows],
  );
  const countries = useMemo(
    () => Array.from(new Set(eventRows.map((e) => e.country || ON).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [eventRows],
  );

  const needle = q.trim().toLowerCase();
  const courseShown = useMemo(() => rows
    .filter((c) => level === 'all' || c.level === level)
    .filter((c) => place === 'all' || (place === ON ? c.online : c.country === place))
    .filter((c) => language === 'all' || c.language === language)
    .filter((c) => !needle || [c.title, c.provider, c.country, c.language, c.accreditedBy, c.awardedBy, c.certificate, c.topics.join(' ')].join(' ').toLowerCase().includes(needle)),
  [rows, level, place, language, needle]);

  const eventShown = useMemo(() => eventRows
    .filter((e) => mode === 'all' || (e.mode === 'online' ? 'online' : 'in_person') === mode)
    .filter((e) => country === 'all' || (e.country || ON) === country)
    .filter((e) => !needle || [e.title, e.organiser, e.country, e.city, e.topics.join(' ')].join(' ').toLowerCase().includes(needle))
    .sort((a, b) => byPrestige(a, b) || (Date.parse(a.starts) || 0) - (Date.parse(b.starts) || 0)), [eventRows, mode, country, needle]);

  const openCourse = !isEvents && openId ? rows.find((c) => c.id === openId) || null : null;
  const openEvent = isEvents && openId ? eventRows.find((e) => e.id === openId) || null : null;
  const activeFeed = part === 'courses' ? courses : part === 'diplomas' ? diplomas : events;
  const stamp = fmtStamp(activeFeed.kind === 'ok' ? activeFeed.generatedAt : null);

  if (openCourse) return <CourseDetail course={openCourse} kind={part === 'diplomas' ? 'diploma' : 'course'} onBack={() => setOpenId(null)} />;
  if (openEvent) return <EventDetail event={openEvent} onBack={() => setOpenId(null)} />;

  const filtering = isEvents
    ? mode !== 'all' || country !== 'all' || Boolean(needle)
    : level !== 'all' || place !== 'all' || language !== 'all' || Boolean(needle);
  const matched = isEvents ? eventShown.length : courseShown.length;

  const clear = () => {
    setQ('');
    if (isEvents) { setMode('all'); setCountry('all'); } else { setLevel('all'); setPlace('all'); setLanguage('all'); }
  };

  const tabs: { key: Part; label: string; count: number }[] = [
    { key: 'courses', label: 'Courses', count: courseRows.length },
    { key: 'diplomas', label: 'Diplomas', count: diplomaRows.length },
    { key: 'events', label: 'Events', count: eventRows.length },
  ];
  /* A tab is a promise that a section exists. It comes off only when there is no feed behind it at
     all: /diplomas/ has no feed file, so its tab can only ever open "there are none yet". A part
     whose feed exists keeps its tab even while the load is failing, because the supply is real and
     the failure is ours to fix - hiding it would bury the rows rather than repair them. The count
     is drawn only when it is known, so a failed load shows the label and no figure. When one tab
     is left the bar goes too: a strip holding a single tab is a control with nothing to choose. */
  const shownTabs = tabs.filter((t) => FEED_PUBLISHED[t.key]);

  const reload = part === 'courses' ? reloadCourses : part === 'diplomas' ? reloadDiplomas : reloadEvents;

  /* The events feed exists and serves rows, so an empty events page is a failed read, not a section
     with no supply. It says so and tells the reader what to do; it does not offer a retry, because
     a control that can only redraw the same card reads as a broken page with a button on it. */

  return (
    <>
      <div className="ui-head">
        <h1 className="ui-title">{TITLES[part]}</h1>
        <p className="ui-lede">{part === 'courses' ? coursesSub(courses) : SUBS[part]}</p>
      </div>

      {shownTabs.length > 1 && (
        <div className="sec-tabs" data-browse role="tablist" aria-label="Courses, diplomas and events">
          {shownTabs.map((t) => (
            <button key={t.key} role="tab" aria-selected={part === t.key} className={part === t.key ? 'on' : ''} onClick={() => onPart(t.key)}>
              {t.label}{t.count > 0 && <b>{t.count}</b>}
            </button>
          ))}
        </div>
      )}

      {total > 0 && (
        <div className="jobs-meta">
          <span className="tag teal">{stamp ? `Updated ${stamp}` : 'No timestamp in the file'}</span>
          <span>{total} {part === 'events' ? (total === 1 ? 'event' : 'events') : part === 'diplomas' ? (total === 1 ? 'diploma' : 'diplomas') : (total === 1 ? 'course' : 'courses')}</span>
        </div>
      )}

      {total === 0 ? (
        <Empty
          kind={activeFeed.kind === 'error' ? 'down' : 'list'}
          {...(part === 'events' && activeFeed.kind !== 'ok'
            ? { title: 'The events list did not load', body: 'Reload in a moment. The events exist and the page could not read the feed.' }
            : feedEmptyCopy(activeFeed.kind === 'ok' ? 'empty' : activeFeed.kind, WHAT[part]))}
          /* A retry belongs on a feed that failed. On a feed that loaded and is empty, or was
             never published, the same button can only produce the same card again, which tells
             the reader a feed exists and is failing. Those states get no action at all. */
          actions={
            activeFeed.kind === 'error'
              ? <button className="btn s" onClick={reload}><IconRefresh size={16} stroke={2} />Try again</button>
              : undefined
          }
        />
      ) : (
        <>
          <div className="jobs-filters" data-browse>
            <label className="jobs-field jobs-field-kw">
              <IconSearch size={16} stroke={1.9} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={isEvents ? 'Search an event or organiser' : part === 'diplomas' ? 'Search a diploma or provider' : 'Search a course or provider'}
                aria-label={isEvents ? 'Search events' : part === 'diplomas' ? 'Search diplomas' : 'Search courses'}
              />
              {q && <button className="jobs-clear" data-browse onClick={() => setQ('')} aria-label="Clear search"><IconX size={14} stroke={2.2} /></button>}
            </label>
            {!isEvents ? (
              <>
                <label className="jobs-field jobs-field-city">
                  <select value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Filter by country or online">
                    <option value="all">All countries</option>
                    {places.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
                {languages.length > 1 && (
                  <label className="jobs-field jobs-field-city">
                    <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Filter by language">
                      <option value="all">All languages</option>
                      {languages.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </label>
                )}
              </>
            ) : (
              <label className="jobs-field jobs-field-city">
                <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Filter by country">
                  <option value="all">All countries</option>
                  {countries.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}
          </div>

          <div className="fund-row" data-browse role="group" aria-label={isEvents ? 'Format' : 'Level'}>
            {!isEvents ? (
              <>
                <button className={'fund-pill level' + (level === 'all' ? ' on' : '')} onClick={() => setLevel('all')}>
                  All levels <b>{rows.length}</b>
                </button>
                {levels.map((l) => (
                  <button key={l} className={'fund-pill level' + (level === l ? ' on' : '')} onClick={() => setLevel(l)}>
                    {levelLabel(l)} <b>{rows.filter((c) => c.level === l).length}</b>
                  </button>
                ))}
              </>
            ) : (
              <>
                <button className={'fund-pill level' + (mode === 'all' ? ' on' : '')} onClick={() => setMode('all')}>
                  All events <b>{eventRows.length}</b>
                </button>
                <button className={'fund-pill level' + (mode === 'online' ? ' on' : '')} onClick={() => setMode('online')}>
                  Online <b>{eventRows.filter((e) => e.mode === 'online').length}</b>
                </button>
                <button className={'fund-pill level' + (mode === 'in_person' ? ' on' : '')} onClick={() => setMode('in_person')}>
                  In person <b>{eventRows.filter((e) => e.mode !== 'online').length}</b>
                </button>
              </>
            )}
          </div>

          {filtering && (
            <p className="jobs-count">
              {`${matched} of ${total} ${matched === 1 ? 'matches' : 'match'}`}
              <button className="jobs-clear-all" data-browse onClick={clear}>Clear filters</button>
            </p>
          )}

          {matched === 0 ? (
            <Empty
              inline
              level={3}
              kind="match"
              title="Nothing matches those filters"
              body={`This section has ${total} ${total === 1 ? 'entry' : 'entries'}; every one of them is hidden by the filters you have on.`}
              actions={<button className="btn s" onClick={clear}>Clear filters</button>}
            />
          ) : (
            <div className="sch-list" data-browse>
              {isEvents
                ? eventShown.map((e) => <EventCard key={e.id} event={e} onOpen={() => setOpenId(e.id)} />)
                : courseShown.map((c) => <CourseCard key={c.id} course={c} onOpen={() => setOpenId(c.id)} />)}
            </div>
          )}
        </>
      )}
    </>
  );
}
