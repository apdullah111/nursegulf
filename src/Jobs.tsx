import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle, IconArrowLeft, IconBriefcase, IconExternalLink, IconMapPin, IconRefresh, IconSearch, IconX,
} from '@tabler/icons-react';
import { byBestForYou, byHighestPay, Country, countryNote, feedAgeHours, fmtDate, fmtSalary, fmtStamp, groupRequisitions, Job, JobsState, loadJobs, noteClaimsEmpty } from './jobs';
import { TeachingState, byApplyBy, isOpen, isRestricted, loadTeaching } from './jobsTeaching';
import { parseFeedCheck } from './linkhealth';
import { Empty } from './Empty';
import { LinkCheck } from './LinkCheck';
import { cardCheckLabel } from './linkhealth';
import { englishOnly } from './english';

const STALE_HOURS = 36;

type Sort = 'best' | 'pay';

const City = ({ city, cities }: { city: string; cities?: string[] }) => {
  /* A vacancy that names nine branches at once is not a vacancy in one city. The row keeps its
     branches in `cities` so the city filter can find it under any of them; with no single city
     the card shows the branches rather than nothing. */
  const label = city || (cities && cities.length ? cities.join(', ') : '');
  return label ? <span className="job-city"><IconMapPin size={13} stroke={1.9} />{label}</span> : null;
};

/* The sweep records when each link was last probed. That is a fact about the check, not a
   claim that the posting is still open, so the tag says when and nothing else. A green tick
   would be wrong the moment a link died between checks, which is exactly the case it would
   be claiming to cover. */
function checkedAgo(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const days = Math.floor((Date.now() - +d) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return `on ${fmtDate(iso)}`;
}

/* A dead apply link is the one fault a visitor can see and we cannot, so the card carries a
   way to say so. The message is prefilled with the row's identity so a report needs no
   typing, and goes to the address the privacy page publishes. */
function reportHref(job: Job): string {
  const subject = `Dead apply link: ${job.id}`;
  const body = [
    'This posting link does not open.',
    '',
    `id: ${job.id}`,
    `title: ${job.title}`,
    `employer: ${job.employer}`,
    `url: ${job.url}`,
    job.last_checked ? `last checked: ${job.last_checked}` : 'last checked: not yet checked',
  ].join('\n');
  return `mailto:nursegulf.eg@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/* The feed carries two facts about a posting the card used to throw away: possibly_closed, and
   older_than_a_year. A card that said "Open posting" over a row flagged possibly closed asserted the
   opposite of what the row says, in the same shape as every card that is fine. So the status line
   states what is known and nothing more: the date is the one the board published, and "last checked"
   beside it is when we read the page. A row carrying both facts gets one line, not two chips. */
function applyLine(job: Job): string {
  const advertised = job.posted ? `last advertised ${fmtDate(job.posted)}` : 'no advertised date in the feed';
  if (job.possiblyClosed && job.olderThanAYear) return `May be closed, and advertised over a year ago - ${advertised}`;
  if (job.possiblyClosed) return `May be closed - ${advertised}`;
  if (job.olderThanAYear) return `Advertised over a year ago - ${advertised}`;
  return 'Open posting';
}

function JobRow({ job }: { job: Job }) {
  return (
    <div className="job-card">
    <a className="job" href={job.url} target="_blank" rel="noopener noreferrer">
      <div className="job-main">
        <h3>{englishOnly(job.title)}</h3>
        <p className="job-sub">
          <span className="job-employer">{job.employer}</span>
          <City city={job.city} cities={job.cities} />
        </p>
        <div className="job-tags">
          {job.salary && <span className="tag pay">{fmtSalary(job.salary)}</span>}
          <span className="tag">{job.posted ? `Posted ${fmtDate(job.posted)}` : 'No posted date in the feed'}</span>
          {job.deadline && <span className="tag">Closes {fmtDate(job.deadline)}</span>}
          {job.requisitions && job.requisitions.length > 1 && <span className="tag">{job.requisitions.length} requisitions</span>}
          <span className="tag">{cardCheckLabel(job.last_checked, checkedAgo)}</span>
          {job.source && <span className="tag">{job.source}</span>}
          {job.sector && <span className="tag">{job.sector}</span>}
        </div>
      </div>
      <span className={'job-go' + (job.possiblyClosed || job.olderThanAYear ? ' warned' : '')}>{applyLine(job)} <IconExternalLink size={15} stroke={2} /></span>
    </a>
    <a className="job-report" href={reportHref(job)}>Report a dead link</a>
    {job.requisitions && job.requisitions.length > 1 && (
      <details className="job-group">
        <summary>{job.requisitions.length} requisitions of this job</summary>
        <ul>
          {job.requisitions.map((r) => (
            <li key={r.id}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a>
              <span className="job-group-meta">
                {r.city || 'Location not published'}
                {r.deadline ? ` \u00b7 closes ${fmtDate(r.deadline)}` : ' \u00b7 no closing date published'}
              </span>
            </li>
          ))}
        </ul>
      </details>
    )}
    </div>
  );
}

function CountryDetail({ country, stamp, onBack, onShowWithJobs, withJobsCount, countries, onPickCountry }: {
  country: Country;
  stamp: string;
  onBack: () => void;
  countries: Country[];
  onPickCountry: (code: string) => void;
  onShowWithJobs: () => void;
  withJobsCount: number;
}) {
  /* The city lives in the address as well as in the select, so a city view can be linked and shared
     the way a country view already can. A city this country does not publish falls back to the whole
     list rather than to an empty page: a shared link that renders nothing is worse than one that
     renders everything. */
  const [city, setCity] = useState<string>(() => {
    try { return new URLSearchParams(window.location.search).get('city') || ''; } catch { return ''; }
  });
  const [kw, setKw] = useState('');
  const [sort, setSort] = useState<Sort>('best');

  useEffect(() => { setCity(''); setKw(''); setSort('best'); }, [country.code]);
  /* Load-more, not a window: a nurse looking for one hospital name needs the browser's own
     find-in-page to keep working, and a window that unmounts rows breaks it. 120 at a time keeps
     the first paint to a few thousand nodes even for a country with 2,449 rows. */
  const [cap, setCap] = useState(120);
  useEffect(() => { setCap(120); }, [country.code, kw, city, sort]);

  const cities = useMemo(
    () => Array.from(new Set(country.jobs.flatMap((j) => (j.cities && j.cities.length ? j.cities : [j.city])).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [country.jobs],
  );
  useEffect(() => { if (city && !cities.includes(city)) setCity(''); }, [cities, city]);
  /* Keep the address in step with the select, and follow back and forward into a city view. */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (city) url.searchParams.set('city', city); else url.searchParams.delete('city');
    window.history.replaceState(null, '', url.toString());
  }, [city]);
  useEffect(() => {
    const onPop = () => {
      try { setCity(new URLSearchParams(window.location.search).get('city') || ''); } catch { /* keep the current city */ }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /* The vacancies a filter leaves, in the chosen order. `shown` then collapses the ones a board
     published more than once into a single card, so the vacancy count and the card count differ
     by design: every vacancy is still on the page, some of them inside a card. */
  const matched = useMemo(() => {
    const needle = kw.trim().toLowerCase();
    return country.jobs
      .filter((j) => (!city || (j.cities && j.cities.length ? j.cities.includes(city) : j.city === city)))
      .filter((j) => !needle || `${j.title} ${j.employer} ${j.city} ${(j.cities ?? []).join(' ')} ${j.sector}`.toLowerCase().includes(needle))
      .sort(sort === 'pay' ? byHighestPay : byBestForYou);
  }, [country.jobs, city, kw, sort]);
  const shown = useMemo(() => groupRequisitions(matched), [matched]);

  const filtering = Boolean(city || kw.trim());
  /* The header counts vacancies; the list shows one entry per advert, so a board that published
     one job several times gives fewer listings than vacancies. Say both numbers, or a visitor who
     counts the listings reads the gap as a broken page. "Listing", not "card": a nurse reads a
     page, and "card" is our word for the box it sits in. */
  const cardCount = shown.length;
  const note = countryNote(country);
  /* A note that explains the emptiness is the specific claim; the card must not make a second,
     weaker one beside it. The card keeps its title and its way out, and defers the reason. */
  const noteExplainsEmpty = Boolean(note) && noteClaimsEmpty(country.note);

  return (
    <section className="jobs-detail">
      {/* The breadcrumb scrolls away, and a reader who lands on a country view then has nothing on
          screen saying other countries exist - one reader concluded the section was Oman only when it
          covers eighteen countries with listings. This bar stays put while scrolling and answers
          "where am I, and where else can I go". */}
      <div className="jobs-country-bar">
        <label htmlFor="jobs-country">Country</label>
        <select id="jobs-country" value={country.code} onChange={(e) => onPickCountry(e.target.value)}>
          {countries
            .slice()
            .sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name))
            .map((c) => (
              <option key={c.code} value={c.code}>{c.name} ({c.jobs.length})</option>
            ))}
        </select>
        <button className="jobs-back" onClick={onBack}><IconArrowLeft size={16} stroke={2} />All countries</button>
      </div>

      <div className="jobs-detail-head">
        <div>
          <h1>{country.name}{country.nameAr && <span className="jobs-ar">{country.nameAr}</span>}</h1>
          <p className="sub">
            {country.jobs.length
              ? filtering
                ? `${matched.length} of ${country.jobs.length} vacancies match${cardCount < matched.length ? `, in ${cardCount} listings` : ''}`
                : `${country.jobs.length} open ${country.jobs.length === 1 ? 'vacancy' : 'vacancies'}${cardCount < country.jobs.length ? ` in ${cardCount} listings` : ''}`
              : 'No open vacancies'}
          </p>
        </div>
        <span className={'jobs-badge' + (country.jobs.length ? ' on' : '')}>{filtering ? matched.length : country.jobs.length}</span>
      </div>

      {note ? <p className="jobs-note">{note}</p> : null}

      {country.jobs.length === 0 ? (
        <Empty
          kind="place"
          title={`Nothing open in ${country.name} today`}
          body={noteExplainsEmpty
            ? 'The note above says why this list is empty. Nothing here is being held back by a filter.'
            : `No board the feed reads has a nursing vacancy in ${country.name} right now. That is the current state of the feed, not a filter hiding anything.`}
          actions={
            withJobsCount > 0
              ? <button className="btn s" onClick={onShowWithJobs}>Show countries with listings</button>
              : undefined
          }
        />
      ) : (
        <>
          <div className="jobs-filters">
            <label className="jobs-field jobs-field-kw">
              <IconSearch size={16} stroke={1.9} />
              <input
                value={kw}
                onChange={(e) => setKw(e.target.value)}
                placeholder="Filter by title, employer or city"
                aria-label="Filter vacancies"
              />
              {kw && <button className="jobs-clear" onClick={() => setKw('')} aria-label="Clear filter"><IconX size={14} stroke={2.2} /></button>}
            </label>
            {cities.length > 1 && (
              <label className="jobs-field jobs-field-city">
                <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="Filter by city">
                  <option value="">All cities</option>
                  {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}
            <div className="jobs-sort" role="group" aria-label="Sort vacancies">
              <span>Sort</span>
              <button className={sort === 'best' ? 'on' : ''} onClick={() => setSort('best')}>Best for you</button>
              <button className={sort === 'pay' ? 'on' : ''} onClick={() => setSort('pay')}>Highest pay</button>
            </div>
          </div>

          <p className="jobs-count">
            {filtering
              ? `${matched.length} of ${country.jobs.length} match${cardCount < matched.length ? `, in ${cardCount} listings` : ''}`
              : `${country.jobs.length} ${country.jobs.length === 1 ? 'vacancy' : 'vacancies'}${cardCount < country.jobs.length ? ` in ${cardCount} listings` : ''}`}
            {filtering && <button className="jobs-clear-all" data-browse="" onClick={() => { setKw(''); setCity(''); }}>Clear filters</button>}
          </p>

          {matched.length === 0 ? (
            <Empty
              inline
              level={3}
              kind="match"
              title="No vacancy here matches that filter"
              body={`${country.name} has ${country.jobs.length} open ${country.jobs.length === 1 ? 'vacancy' : 'vacancies'}; the filter is hiding all of them.`}
              actions={<button className="btn s" onClick={() => { setKw(''); setCity(''); }}>Clear filters</button>}
            />
          ) : (
            <>
              <div className="job-list">{shown.slice(0, cap).map((j) => <JobRow key={j.id} job={j} />)}</div>
              {shown.length > cap && (
                <p className="jobs-count">
                  Showing {Math.min(cap, shown.length)} of {shown.length} cards.
                  <button className="jobs-clear-all" data-browse="" onClick={() => setCap((c) => c + 120)}>Show 120 more</button>
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

/* Two tracks, two kinds of nursing job, switched at the top of the page:

     بكالوريوس  the nursing feed, exactly as it was, every country and the picker intact
     المعيدين   nursing posts at universities: demonstrator, lecturer, teaching assistant and
                clinical instructor, in a college of nursing or a nursing department

   There was a third tab, المدرسين, for school teaching posts in England. It is gone: the site is
   nursing and nothing else, so a school teaching vacancy has no business here, and its feed is
   no longer published. */
type Track = 'bsc' | 'academic';

const TRACKS: { key: Track; en: string }[] = [
  { key: 'bsc', en: 'Nursing' },
  { key: 'academic', en: 'Academic' },
];

function JobsTabs({ track, onPick }: { track: Track; onPick: (t: Track) => void }) {
  return (
    <div className="jobs-tracks" role="tablist" aria-label="Which jobs">
      {TRACKS.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={track === t.key}
          className={'jobs-track' + (track === t.key ? ' on' : '')}
          onClick={() => onPick(t.key)}
        >
          <span className="jobs-track-en">{t.en}</span>
        </button>
      ))}
    </div>
  );
}



function TeachingTrack({
  path = 'jobs/demonstrator/index.json',
  countryNames = {},
  title = 'المدرسين',
  lede = "Nursing posts at universities, in a college of nursing or a nursing department.",
  academic = false,
  emptyTitle = 'This track is being filled',
  emptyBody = "Academic appointments go out on a university's own faculty pages rather than on the job boards this site reads, so there is no verified post to show yet.",
}: {
  path?: string;
  countryNames?: Record<string, string>;
  title?: string;
  lede?: string;
  academic?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
}) {
  const [state, setState] = useState<TeachingState>({ kind: 'loading' });

  const load = useCallback(() => {
    setState({ kind: 'loading' });
    loadTeaching(path).then(setState);
  }, [path]);

  useEffect(() => { load(); }, [load]);

  if (state.kind === 'loading') {
    return (
      <>
        <div className="ui-head">
          <h1 className="ui-title">{title}</h1>
          <p className="ui-lede">{lede}</p>
        </div>
        <p className="ui-note" role="status">Reading today&rsquo;s file.</p>
      </>
    );
  }

  if (state.kind !== 'ok') {
    const missing = state.kind === 'missing';
    return (
      <>
        <div className="ui-head">
          <h1 className="ui-title">{title}</h1>
        </div>
        <Empty
          kind="down"
          title={missing ? 'This list is not published yet' : 'This list could not be read'}
          body={
            missing
              ? 'The file this track reads has not been published. Nothing that should be here is missing; there is nothing to list yet.'
              : 'The file is there but it did not load. One retry is worth trying; if it fails again the feed needs a fix on our side.'
          }
          actions={<button className="btn s" onClick={load}><IconRefresh size={16} stroke={2} />Try again</button>}
        />
      </>
    );
  }

  const doc = state.doc;
  const now = Date.now();
  const openRaw = doc.jobs.filter((r) => isOpen(r, now));
  /* A tab that leads with posts the reader cannot take is worse than a short tab: on the academic
     track the rows open to everyone come first, and a nationality restriction stays visible on the
     rows that carry one rather than being hidden. */
  const open = academic
    ? [...openRaw].sort((a, b) => Number(isRestricted(a)) - Number(isRestricted(b)) || byApplyBy(a, b))
    : openRaw;
  const employers = new Set(doc.jobs.map((r) => r.employer)).size;
  const stamp = doc.generatedAt ? fmtStamp(doc.generatedAt) : '';
  const age = doc.generatedAt ? feedAgeHours(doc.generatedAt) : null;

  /* WHAT THE FILE DOES NOT SAY (26 December 2026). A track whose collector could not sweep its boards
     renders an empty list, and an empty list reads as "there is no post". The feed carries the answer
     in boards_not_swept, and until now nothing read it: null when the file does not report the sweep,
     a list of board names when it reports boards it could not read. Both states get a sentence; a
     reported clean sweep gets none, because that is the one case where the list speaks for itself. */
  const notSwept = doc.boardsNotSwept;
  const sweepNote =
    notSwept === null
      ? 'The file for this track does not say which boards were read, so an empty list here is not evidence that there is no post.'
      : notSwept.length
        ? `Not swept on the last run: ${notSwept.join(', ')}. Only the boards that were read are listed.`
        : '';

  /* The file is rebuilt daily and its earliest apply-by date is the day after it was built, so a
     list that has stopped being rebuilt is not current. The page keeps the date it was built and
     says so instead of presenting old posts as open. */
  /* Some feeds carry no attribution at all - the demonstrator feed is read from each university's
     own careers page - and an empty paragraph at the foot of the page is a line of nothing. */
  const attribution = (doc.attribution || doc.source || doc.licence || doc.sourceUrl) ? (
    <p className="jobs-attrib">
      {doc.attribution || (doc.source ? `Source: ${doc.source}.` : '')}
      {doc.sourceUrl && (
        <>
          {' '}
          <a href={doc.sourceUrl} target="_blank" rel="noreferrer">Teaching Vacancies<IconExternalLink size={13} stroke={2} /></a>
        </>
      )}
      {doc.licence && <span className="jobs-attrib-lic">{doc.licence}</span>}
    </p>
  ) : null;

  return (
    <>
      <div className="ui-head">
        <h1 className="ui-title">{title}</h1>
        <p className="ui-lede">{lede}</p>
      </div>

      <div className="jobs-meta">
        <span className="tag teal">{stamp ? `Updated ${stamp}` : 'No timestamp in the file'}</span>
        <span>{open.length} open {open.length === 1 ? 'post' : 'posts'} from {employers} {employers === 1 ? 'employer' : 'employers'}</span>
        {doc.count !== null && doc.count !== doc.jobs.length && <span>{doc.jobs.length} in the file</span>}
      </div>

      {attribution}

      {/* The banner states what happened and nothing about what the page intends. It said "It is rebuilt
          every day" until 16 December, then "It is rebuilt daily, so that has stopped for now" - which
          is the same promise, merely subordinated, in the one sentence a reader meets when the promise
          has already failed. A page prints what happened, not what it intends: the rebuild date it
          carries is the fact, and how often the builder means to run is not something this file can
          evidence. */}
      {age !== null && age > STALE_HOURS && (
        <p className="jobs-warn">
          <IconAlertTriangle size={15} stroke={2} />
          This file was last rebuilt {Math.floor(age / 24)} {Math.floor(age / 24) === 1 ? 'day' : 'days'} ago, so the
          apply-by dates below may already have passed. The page prints the date the file carries rather than calling
          old posts current.
        </p>
      )}

      {open.length === 0 && doc.jobs.length === 0 && (
        <Empty kind="list" title={emptyTitle} body={sweepNote || emptyBody} />
      )}

      {/* rows to show, and the file still says something was not read: the rows stand, and the
          sentence sits above them rather than being hidden because the list is not empty */}
      {open.length > 0 && sweepNote && (
        <p className="jobs-warn">
          <IconAlertTriangle size={15} stroke={2} />
          {sweepNote}
        </p>
      )}

      {open.length === 0 && doc.jobs.length > 0 && (
        <p className="jobs-warn">
          <IconAlertTriangle size={15} stroke={2} />
          Every posting in the last file has passed its apply-by date{stamp ? ` (file built ${stamp})` : ''}, so none is shown as open. The list returns with the next rebuild.
        </p>
      )}

      {open.length > 0 && (
        <div className="jobs-teach-list">
          {open.map((r) => (
            <a key={r.id} className="jobs-teach-row" href={r.url} target="_blank" rel="noreferrer">
              <span className="jobs-teach-title">{r.title}</span>
              {/* The announcement's own Arabic heading used to be printed here, under the English
                  gloss, on the rows whose feed record carried one. The interface is English (owner,
                  11 December, final), so the native field stays in the feed for matching and is not
                  printed. A pool row keeps its sentence, because that sentence is ours. */}
              {academic && r.pool && (
                <span className="jobs-teach-native">
                  {/* the flag is the fact, the sentence is ours: the file never carries copy */}
                  Open pool, no closing date
                </span>
              )}
              <span className="jobs-teach-emp">{r.employer}</span>
              {academic ? (
                /* four things and nothing else: the post, the university, the country, the city.
                   No pay, no grade, no contract detail, no faculty (owner, 2026-12-10). */
                <span className="jobs-teach-meta">
                  <span>{countryNames[String(r.country ?? '').toUpperCase()] || r.country}</span>
                  {r.city && <><IconMapPin size={13} stroke={2} />{r.city}</>}
                  {/* A post a reader cannot take has to say so on the row: two rows can read
                      identically and only one of them be open to them. */}
                  {isRestricted(r) && <span className="jobs-elig-warn">{r.eligibility}</span>}
                </span>
              ) : (
                <span className="jobs-teach-meta">
                  {r.city && <><IconMapPin size={13} stroke={2} />{r.city}</>}
                  {r.level && <span>{r.level}</span>}
                  {r.eligibility && <span className={isRestricted(r) ? 'jobs-elig-warn' : 'jobs-elig'}>{r.eligibility}</span>}
                  {r.deadline && <span>Apply by {fmtDate(r.deadline)}</span>}
                  {r.posted && <span>Posted {fmtDate(r.posted)}</span>}
                </span>
              )}
            </a>
          ))}
        </div>
      )}

      {attribution}
    </>
  );
}

export function Jobs() {
  const [track, setTrack] = useState<Track>('bsc');
  const [state, setState] = useState<JobsState>({ kind: 'loading' });
  /* The country lives in the URL, so a country view can be shared, bookmarked, reloaded and reached
     with the back button. Without it /jobs/ was the only address and a reload returned to the grid. */
  const [picked, setPicked] = useState<string | null>(() => {
    try {
      const v = new URLSearchParams(window.location.search).get('country');
      return v ? v.toUpperCase() : null;
    } catch { return null; }
  });
  const [q, setQ] = useState('');

  const load = useCallback(() => {
    setState({ kind: 'loading' });
    loadJobs().then(setState);
  }, []);

  useEffect(() => { load(); }, [load]);

  const feed = state.kind === 'ok' ? state.feed : null;
  const countries = feed?.countries || [];

  const withJobs = useMemo(
    () => countries.filter((c: any) => c.jobs.length > 0).sort((a: any, b: any) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name)),
    [countries],
  );

  const needle = q.trim().toLowerCase();
  const match = (c: Country) => !needle || c.name.toLowerCase().includes(needle) || c.nameAr.includes(q.trim()) || c.code.toLowerCase() === needle;
  const shownWith = withJobs.filter(match);

  /* A covered country with no rows this week is still a country the feed covers. Listing it only
     when it has vacancies made a nurse who typed Qatar read "No country matches", which says the
     site never heard of Qatar rather than that Qatar is covered and empty today (owner, 2026-12-10).
     These open like any other country: the detail view carries the reason from the manifest. */
  const withNone = useMemo(
    () => countries.filter((c: any) => !((c.count ?? c.jobs.length) > 0)).sort((a: any, b: any) => a.name.localeCompare(b.name)),
    [countries],
  );
  const shownNone = withNone.filter(match);

  const selected = picked ? countries.find((c) => c.code === picked) || null : null;

  /* Write the pick into the address, and follow the browser's back and forward buttons back out of it. */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (picked) url.searchParams.set('country', picked); else url.searchParams.delete('country');
    window.history.replaceState(null, '', url.toString());
  }, [picked]);
  useEffect(() => {
    const onPop = () => {
      const v = new URLSearchParams(window.location.search).get('country');
      setPicked(v ? v.toUpperCase() : null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const stamp = feed ? fmtStamp(feed.generatedAt) || 'an undated feed' : '';
  const age = feed ? feedAgeHours(feed.generatedAt) : null;

  /* The track switch sits after every hook in this component. Put it above the useMemo and the
     number of hooks changes between renders, which React refuses, and the first time this shipped
     it took the whole page down on the first click. */
  if (track === 'academic') {
    return (
      <>
        <JobsTabs track={track} onPick={setTrack} />
        <TeachingTrack
          path="jobs/demonstrator/index.json"
          countryNames={Object.fromEntries(countries.map((c: any) => [c.code, c.name]))}
          title="Academic"
          lede="Nursing posts at universities: demonstrator, teaching assistant, lecturer and clinical instructor, in a college of nursing or a nursing department. Each card carries the employer, the country and the city."
          academic
        />
      </>
    );
  }

  if (state.kind === 'loading') {
    /* The skeleton is the shape of what is coming: the same grid, the same
       tile height, the same count line above it. When the file lands the page
       does not move. */
    return (
      <>
        <JobsTabs track={track} onPick={setTrack} />
        <div className="ui-head">
          <h1 className="ui-title">Jobs</h1>
          <p className="ui-lede">Nursing vacancies by country, from the boards the feed reads.</p>
        </div>
        <div className="ui-grid" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="ui-skel-card" style={{ minHeight: 64 }}>
              <span className="ui-skel ui-skel-line ui-skel-line--title" />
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
        <JobsTabs track={track} onPick={setTrack} />
        <div className="ui-head">
          <h1 className="ui-title">Jobs</h1>
        </div>
        <Empty
          kind="down"
          title={missing ? 'The jobs list is not published yet' : 'The jobs list could not be read'}
          body={
            missing
              ? 'The file the site reads for vacancies has not been published. Nothing is missing from the page that should be here; there is nothing to list today.'
              : 'The file is there but it did not load. One retry is worth trying; if it fails again the feed needs a fix on our side.'
          }
          actions={<button className="btn s" onClick={load}><IconRefresh size={16} stroke={2} />Try again</button>}
        />
      </>
    );
  }

  /* The count is what the page can show: the rows that arrived, not a number stored beside them. */
  const total = state.feed.countries.reduce((n: number, c: any) => n + c.jobs.length, 0);

  if (selected) {
    return (
      <CountryDetail
        country={selected}
        stamp={stamp}
        onBack={() => setPicked(null)}
        withJobsCount={withJobs.length}
        onShowWithJobs={() => setPicked(null)}
        countries={countries}
        onPickCountry={(code) => setPicked(code)}
      />
    );
  }

  return (
    <>
      <JobsTabs track={track} onPick={setTrack} />
      <div className="ui-head">
        <h1 className="ui-title">Jobs</h1>
        <p className="ui-lede">Nursing vacancies in every country the feed covers.</p>
      </div>

      <div className="jobs-meta">
        <span className="tag teal">{stamp ? `Updated ${stamp}` : 'No timestamp in the feed'}</span>
        <span>{total} open {total === 1 ? 'vacancy' : 'vacancies'} across {withJobs.length} countries with listings</span>
        <LinkCheck feed="jobs" one="posting" many="postings" health={parseFeedCheck(state.feed.linkCheck)} />
      </div>

      {age !== null && age > STALE_HOURS && (
        <p className="jobs-warn">
          <IconAlertTriangle size={15} stroke={2} />
          The feed has not refreshed for {Math.floor(age / 24)} {Math.floor(age / 24) === 1 ? 'day' : 'days'}, so these listings
          may already be closed.
        </p>
      )}

      <div className="jobs-filters jobs-filters-top">
        <label className="jobs-field jobs-field-kw">
          <IconSearch size={16} stroke={1.9} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a country" aria-label="Search a country" />
          {q && <button className="jobs-clear" onClick={() => setQ('')} aria-label="Clear search"><IconX size={14} stroke={2.2} /></button>}
        </label>
      </div>

      {shownWith.length > 0 && (
        <>
          <h2 className="jobs-group-h">With open jobs <span>{shownWith.length}</span></h2>
          <div className="jobs-grid">
            {shownWith.map((c) => (
              <button key={c.code} className="jobs-country on" onClick={() => setPicked(c.code)}>
                <span className="jobs-country-name">
                  {c.name}
                  {c.nameAr && <em>{c.nameAr}</em>}
                </span>
                <span className="jobs-country-count">{c.jobs.length}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {shownNone.length > 0 && (
        <>
          <h2 className="jobs-group-h">Covered, no vacancies this week <span>{shownNone.length}</span></h2>
          <div className="jobs-grid">
            {shownNone.map((c) => (
              <button key={c.code} className="jobs-country" onClick={() => setPicked(c.code)}>
                <span className="jobs-country-name">
                  {c.name}
                  {c.nameAr && <em>{c.nameAr}</em>}
                </span>
                <span className="jobs-country-count">0</span>
              </button>
            ))}
          </div>
        </>
      )}

      {shownWith.length === 0 && shownNone.length === 0 && needle && (
        <Empty
          inline
          level={3}
          kind="match"
          title="No country matches"
          body={`The feed covers ${countries.length} ${countries.length === 1 ? 'country' : 'countries'}; the search is hiding all of them.`}
          actions={<button className="btn s" onClick={() => setQ('')}>Show every country</button>}
        />
      )}

      {countries.length === 0 && (
        <Empty
          kind="list"
          title="The feed has no countries in it"
          body="The file loaded and it carries no countries, which is a fault in the feed rather than an empty section. Retrying is worth one attempt."
          actions={<button className="btn s" onClick={load}><IconRefresh size={16} stroke={2} />Try again</button>}
        />
      )}

    </>
  );
}
