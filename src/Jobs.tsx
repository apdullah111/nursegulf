import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle, IconArrowLeft, IconBriefcase, IconExternalLink, IconMapPin, IconRefresh, IconSearch, IconX,
} from '@tabler/icons-react';
import {
  Country, JobsState, Job, byBestForYou, byHighestPay, feedAgeHours, fmtDate, fmtSalary, fmtStamp, loadJobs,
  totalJobs,
} from './jobs';

const STALE_HOURS = 36;

type Sort = 'best' | 'pay';

const City = ({ city }: { city: string }) =>
  city ? <span className="job-city"><IconMapPin size={13} stroke={1.9} />{city}</span> : null;

function JobRow({ job }: { job: Job }) {
  return (
    <a className="job" href={job.url} target="_blank" rel="noopener noreferrer">
      <div className="job-main">
        <h3>{job.title}</h3>
        <p className="job-sub">
          <span className="job-employer">{job.employer}</span>
          <City city={job.city} />
        </p>
        <div className="job-tags">
          {job.salary && <span className="tag pay">{fmtSalary(job.salary)}</span>}
          <span className="tag">{job.posted ? `Posted ${fmtDate(job.posted)}` : 'No posted date in the feed'}</span>
          {job.source && <span className="tag">{job.source}</span>}
          {job.sector && <span className="tag">{job.sector}</span>}
        </div>
      </div>
      <span className="job-go">Open posting <IconExternalLink size={15} stroke={2} /></span>
    </a>
  );
}

function CountryDetail({ country, stamp, onBack, onShowWithJobs, withJobsCount }: {
  country: Country;
  stamp: string;
  onBack: () => void;
  onShowWithJobs: () => void;
  withJobsCount: number;
}) {
  const [city, setCity] = useState('');
  const [kw, setKw] = useState('');
  const [sort, setSort] = useState<Sort>('best');

  useEffect(() => { setCity(''); setKw(''); setSort('best'); }, [country.code]);

  const cities = useMemo(
    () => Array.from(new Set(country.jobs.map((j) => j.city).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [country.jobs],
  );

  const shown = useMemo(() => {
    const needle = kw.trim().toLowerCase();
    return country.jobs
      .filter((j) => (!city || j.city === city))
      .filter((j) => !needle || `${j.title} ${j.employer} ${j.city} ${j.sector}`.toLowerCase().includes(needle))
      .sort(sort === 'pay' ? byHighestPay : byBestForYou);
  }, [country.jobs, city, kw, sort]);

  const filtering = Boolean(city || kw.trim());

  return (
    <section className="jobs-detail">
      <button className="jobs-back" onClick={onBack}><IconArrowLeft size={16} stroke={2} />All countries</button>

      <div className="jobs-detail-head">
        <div>
          <h1>{country.name}{country.nameAr && <span className="jobs-ar">{country.nameAr}</span>}</h1>
          <p className="sub">
            {country.jobs.length
              ? filtering
                ? `${shown.length} of ${country.jobs.length} vacancies match`
                : `${country.jobs.length} open ${country.jobs.length === 1 ? 'vacancy' : 'vacancies'}`
              : 'No open vacancies'}
          </p>
        </div>
        <span className={'jobs-badge' + (country.jobs.length ? ' on' : '')}>{filtering ? shown.length : country.jobs.length}</span>
      </div>

      {country.jobs.length === 0 ? (
        <div className="card pad jobs-empty">
          <div className="jobs-empty-ic"><IconBriefcase size={22} stroke={1.7} /></div>
          <div>
            <h3>Nothing open in {country.name} today</h3>
            {withJobsCount > 0 && (
              <button className="btn s jobs-empty-btn" onClick={onShowWithJobs}>Show countries with jobs</button>
            )}
          </div>
        </div>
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
              ? `${shown.length} of ${country.jobs.length} match`
              : `${country.jobs.length} ${country.jobs.length === 1 ? 'vacancy' : 'vacancies'}`}
            {filtering && <button className="jobs-clear-all" onClick={() => { setKw(''); setCity(''); }}>Clear filters</button>}
          </p>

          {shown.length === 0 ? (
            <div className="card pad jobs-empty">
              <div className="jobs-empty-ic"><IconSearch size={22} stroke={1.7} /></div>
              <div>
                <h3>No vacancy here matches that filter</h3>
                <button className="btn s jobs-empty-btn" onClick={() => { setKw(''); setCity(''); }}>Clear filters</button>
              </div>
            </div>
          ) : (
            <div className="job-list">{shown.map((j) => <JobRow key={j.id} job={j} />)}</div>
          )}
        </>
      )}
    </section>
  );
}

export function Jobs() {
  const [state, setState] = useState<JobsState>({ kind: 'loading' });
  const [picked, setPicked] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [onlyWithJobs, setOnlyWithJobs] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);

  const load = useCallback(() => {
    setState({ kind: 'loading' });
    loadJobs().then(setState);
  }, []);

  useEffect(() => { load(); }, [load]);

  const feed = state.kind === 'ok' ? state.feed : null;
  const countries = feed?.countries || [];

  const withJobs = useMemo(
    () => countries.filter((c) => c.jobs.length > 0).sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name)),
    [countries],
  );
  const without = useMemo(
    () => countries.filter((c) => c.jobs.length === 0).sort((a, b) => a.name.localeCompare(b.name)),
    [countries],
  );

  const needle = q.trim().toLowerCase();
  const match = (c: Country) => !needle || c.name.toLowerCase().includes(needle) || c.nameAr.includes(q.trim()) || c.code.toLowerCase() === needle;
  const shownWith = withJobs.filter(match);
  const shownWithout = without.filter(match);

  const selected = picked ? countries.find((c) => c.code === picked) || null : null;
  const stamp = feed ? fmtStamp(feed.generatedAt) || 'an undated feed' : '';
  const age = feed ? feedAgeHours(feed.generatedAt) : null;

  if (state.kind === 'loading') {
    return (
      <>
        <h1 style={{ marginBottom: 8 }}>Jobs</h1>
        <p className="sub">Nursing vacancies by country, from the boards the feed reads. Loading today's file…</p>
        <div className="card pad jobs-skel">
          <span className="jobs-spin" /> Reading jobs/index.json
        </div>
      </>
    );
  }

  if (state.kind === 'missing' || state.kind === 'error') {
    const missing = state.kind === 'missing';
    return (
      <>
        <h1 style={{ marginBottom: 8 }}>Jobs</h1>
        <div className="card pad jobs-fail">
          <div className="jobs-fail-ic"><IconAlertTriangle size={22} stroke={1.8} /></div>
          <div>
            <h3>{missing ? 'The jobs feed is not there' : 'The jobs feed could not be read'}</h3>
            <button className="btn s jobs-empty-btn" onClick={load}><IconRefresh size={16} stroke={2} />Try again</button>
          </div>
        </div>
      </>
    );
  }

  const total = totalJobs(state.feed);

  if (selected) {
    return (
      <>
        <CountryDetail
          country={selected}
          stamp={stamp}
          onBack={() => setPicked(null)}
          withJobsCount={withJobs.length}
          onShowWithJobs={() => { setOnlyWithJobs(true); setPicked(null); }}
        />
      </>
    );
  }

  return (
    <>
      <h1 style={{ marginBottom: 8 }}>Jobs</h1>
      <p className="sub">Nursing vacancies in every country the feed covers.</p>

      <div className="jobs-meta">
        <span className="tag teal">{stamp ? `Updated ${stamp}` : 'No timestamp in the feed'}</span>
        <span>{total} open {total === 1 ? 'vacancy' : 'vacancies'} across {withJobs.length} of {countries.length} countries</span>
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
        <button className={'jobs-toggle' + (onlyWithJobs ? ' on' : '')} onClick={() => setOnlyWithJobs((v) => !v)}>
          Only countries with jobs
        </button>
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

      {!onlyWithJobs && shownWithout.length > 0 && (
        <>
          <button
            className="jobs-group-h muted jobs-group-toggle"
            onClick={() => setShowEmpty((v) => !v)}
            aria-expanded={showEmpty || Boolean(needle)}
          >
            No jobs in today's feed <span>{shownWithout.length}</span>
            <em>{showEmpty || needle ? 'Hide' : 'Show'}</em>
          </button>
          {(showEmpty || Boolean(needle)) && (
            <div className="jobs-grid">
              {shownWithout.map((c) => (
                <button key={c.code} className="jobs-country" onClick={() => setPicked(c.code)}>
                  <span className="jobs-country-name">
                    {c.name}
                    {c.nameAr && <em>{c.nameAr}</em>}
                  </span>
                  <span className="jobs-country-count">0</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {shownWith.length === 0 && (onlyWithJobs || needle) && (
        <div className="card pad jobs-empty">
          <div className="jobs-empty-ic"><IconSearch size={22} stroke={1.7} /></div>
          <div>
            <h3>No country matches</h3>
            <button className="btn s jobs-empty-btn" onClick={() => { setQ(''); setOnlyWithJobs(false); }}>Show every country</button>
          </div>
        </div>
      )}

      {countries.length === 0 && (
        <div className="card pad jobs-empty">
          <div className="jobs-empty-ic"><IconAlertTriangle size={22} stroke={1.7} /></div>
          <div>
            <h3>The feed has no countries</h3>
            <button className="btn s jobs-empty-btn" onClick={load}><IconRefresh size={16} stroke={2} />Try again</button>
          </div>
        </div>
      )}

    </>
  );
}
