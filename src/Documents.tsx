import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconAlertTriangle, IconSearch, IconX } from '@tabler/icons-react';
import {
  Doc, DocumentsState, countryGroups, downloadable, fmtChecked, fmtKind, fmtSize, fmtSweep, hostOf, loadDocuments,
  purposeLabel, purposeRank,
} from './documents';
import { DOCUMENTS_SNAPSHOT } from './generated/documents';

/* The card face is the form's name and the download, and nothing else. Everything that makes the
   section trustworthy - who issues it, the version printed on the form, the day we last read it,
   where it came from - sits behind one small control, closed by default. A reader who wants the
   sick-leave form taps download and goes; a reader who wants the date opens Details. */

const BASE = (import.meta as any).env?.BASE_URL || '/';

/* Where a mirrored file actually sits once the site is built: the collector's output is published
   under documents/, so a manifest entry of files/<sha>.pdf is served at /documents/files/<sha>.pdf.
   Resolved in one place so a card can never point at a path the build did not write. */
const fileHref = (doc: Doc) => {
  const d = doc.download || '';
  if (/^https?:/i.test(d)) return d;
  return BASE + 'documents/' + d.replace(/^\.?\//, '');
};

const Button = ({ doc }: { doc: Doc }) => {
  const [go, setGo] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const press = useCallback(() => {
    if (go) return; // a second tap must not replay it
    setGo(true);
    timer.current = window.setTimeout(() => setGo(false), 460);
  }, [go]);
  const size = fmtSize(doc.bytes);
  return (
    <a
      className={go ? 'doc-btn is-go' : 'doc-btn'}
      href={fileHref(doc)}
      download={doc.filename || undefined}
      onClick={press}
    >
      Download<span className="doc-btn-meta"> · {fmtKind(doc.content_type)} · {size}</span>
    </a>
  );
};

const Card = ({ doc, level = 'h4' }: { doc: Doc; level?: 'h3' | 'h4' }) => {
  const Title = level;
  const rows: [string, React.ReactNode][] = [
    ['Issued by', doc.authority || ''],
    ['Country', doc.country || ''],
    ['Version', doc.version || ''],
    ['Checked', fmtChecked(doc.last_verified)],
    ['File', [fmtKind(doc.content_type), fmtSize(doc.bytes)].filter(Boolean).join(' · ')],
    ['Source', <a href={doc.url} target="_blank" rel="noopener noreferrer">{hostOf(doc.url) || doc.url}</a>],
  ];
  const shown = rows.filter(([, v]) => v);
  return (
    /* A stable address per document, so a pathway step can send a reader to the exact card
       instead of the top of a long page: /documents/#d-<id>. */
    <article className="doc-card" id={'d-' + doc.id}>
      <Title className="doc-title">{doc.title}</Title>
      {doc.link_only ? (
        /* No mirrored copy: the publisher refuses automated fetches. The control says where the file
           opens rather than offering a download that would fail. */
        <a className="doc-btn doc-btn-out" href={doc.url} target="_blank" rel="noopener noreferrer">
          Open on {hostOf(doc.url)}
        </a>
      ) : downloadable(doc) ? (
        <Button doc={doc} />
      ) : (
        <p className="doc-off">
          {doc.status === 'changed'
            ? 'Taken down: the publisher now serves a different file at this address.'
            : doc.status === 'missing'
              ? 'Taken down: this address no longer serves the document.'
              : doc.status === 'retired'
                ? 'This edition has been replaced and is no longer published.'
                : 'Not mirrored yet.'}
        </p>
      )}
      {doc.status === 'unverified' && (
        <p className="doc-soft">We could not reach the publisher on the last sweep. The copy above is the one we read on {fmtChecked(doc.last_verified)}.</p>
      )}
      <details className="doc-more">
        <summary>Details</summary>
        <dl>
          {shown.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </article>
  );
};

export const Documents = () => {
  /* The build's snapshot renders first, so the rows are in the served HTML and there is no empty
     flash; the fetch below only replaces it when the manifest answers.

     The sweep stamp is the exception, and it is deliberately empty here. A stamp in the served HTML
     is a number baked at build time, and the sweep moves without a rebuild: main's page read "last
     sweep 14:20 UTC" for six hours while state.json said 19:23, on a host that serves the committed
     file byte for byte. A number that only exists when the data behind it does cannot be
     contradicted by its own state file, on either host, at any publish cadence - so the prerendered
     page carries no sweep sentence at all and the fetch below prints one. A reader with JavaScript
     off sees no date rather than a stale one, which is the honest trade. */
  const [state, setState] = useState<DocumentsState | { kind: 'loading' }>({
    kind: 'ok',
    documents: DOCUMENTS_SNAPSHOT.documents,
    counts: DOCUMENTS_SNAPSHOT.counts,
    probeAt: '',
  });
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    /* The stamp comes from the manifest this fetch reads, and from nothing else. It used to fall back
       to the build's snapshot value, which put a build-time number on a page whose own state file had
       moved on; the fallback is what the absence of a stamp now replaces. */
    loadDocuments().then((next) => {
      if (next.kind === 'ok') setState(next);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  /* A link from a pathway step arrives as /documents/#d-<id>. The browser scrolls to it before the
     app has hydrated, and the first-visit intro holds the page still while it is up, so the anchor
     lands at the top instead of on the card. Scroll again once, after the intro has had its moment. */
  useEffect(() => {
    const m = /^#d-(.+)$/.exec(window.location.hash);
    if (!m) return;
    /* Scrolling once is not enough: the intro holds the page, and rows above the target settle as
       their own layout lands, so a single scroll can end hundreds of pixels off. Repeat until the
       card sits at the top, then stop. */
    const el = document.getElementById('d-' + m[1]);
    if (!el) return;
    const timers: number[] = [];
    const go = () => {
      const top = el.getBoundingClientRect().top;
      if (Math.abs(top) > 8) el.scrollIntoView({ block: 'start' });
    };
    for (const ms of [0, 350, 900, 1600, 2600]) timers.push(window.setTimeout(go, ms));
    /* A second anchor on the same page is a fragment change, not a mount: the app does not remount,
       so the effect above never runs again and the reader stays where they were. */
    const onHash = () => { if (window.location.hash === '#d-' + m[1]) go(); };
    window.addEventListener('hashchange', onHash);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  const documents = state.kind === 'ok' ? state.documents : [];
  const q = query.trim().toLowerCase();

  const matches = useMemo(
    () => documents.filter((d) => !q || `${d.title} ${d.authority || ''} ${d.country} ${d.line || ''} ${purposeLabel(d.purpose)}`.toLowerCase().includes(q)),
    [documents, q],
  );
  /* Paperwork first, then the reference shelf: a station lift list is not a form, and the section
     holds both without pretending otherwise. */
  const forms = matches.filter((d) => (d.section || 'forms') !== 'guides');
  const guides = matches.filter((d) => d.section === 'guides');
  const countries = countryGroups(forms);
  const total = state.kind === 'ok' ? state.documents.length : 0;
  const verified = state.kind === 'ok' ? state.counts.ok || 0 : 0;
  const links = state.kind === 'ok' ? state.counts.link || 0 : 0;
  /* The sweep the page may print, or nothing. Empty is a real answer: a manifest that does not say
     where its date came from prints no sweep at all, and the sentences below then stop referring to
     one. */
  const stampAt = state.kind === 'ok' ? state.probeAt : '';
  const takenDown = state.kind === 'ok' ? (state.counts.changed || 0) + (state.counts.missing || 0) : 0;
  const retired = state.kind === 'ok' ? state.counts.retired || 0 : 0;

  return (
    <div className="doc-wrap">
      <header className="doc-head">
        <span className="doc-kicker">Documents</span>
        <h1>Every official form, ready to print</h1>
        <p className="doc-lede">The forms a nurse actually has to print, sign and hand in, taken from the authority that publishes each one. Most are mirrored here and served from this site; where the publisher does not allow a copy, the row opens the document on their site and says so. Print it, fill it in, hand it over.</p>
        {state.kind === 'ok' && (
          <p className="doc-stamp">{total} documents · {verified} verified{links ? ` · ${links} open on the publisher's site` : ''}{takenDown ? ` · ${takenDown} taken down` : ''}{retired ? ` · ${retired} retired` : ''}{state.probeAt ? ` · last sweep ${fmtSweep(state.probeAt)}` : ''}</p>
        )}
      </header>

      <div className="doc-tools">
        <label className="doc-search">
          <IconSearch size={16} stroke={1.9} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by form, authority or purpose"
            aria-label="Search by form, authority or purpose"
          />
          {query && (
            <button type="button" className="doc-clear" onClick={() => setQuery('')} aria-label="Clear the search">
              <IconX size={15} stroke={2} />
            </button>
          )}
        </label>
        <nav className="doc-chips" aria-label="Countries">
          {countryGroups(documents).map((c) => (
            <a key={c} href={`#doc-${c.replace(/[^a-z]+/gi, '-').toLowerCase()}`}>{c}</a>
          ))}
        </nav>
      </div>

      {state.kind === 'loading' && <p className="doc-note">Loading the catalogue…</p>}
      {state.kind === 'missing' && <p className="doc-note">The catalogue has not been published yet.</p>}
      {state.kind === 'error' && (
        <p className="doc-note"><IconAlertTriangle size={15} stroke={1.9} /> {state.detail}</p>
      )}
      {state.kind === 'ok' && !matches.length && <p className="doc-note">No form matches that name. Try the authority instead: SCFHS, NOSI, IRS, a state board.</p>}
      {/* Filtering 200 rows: the reader needs to know how much of the catalogue is still on screen,
          and the country and purpose headings below already say where the matches are. */}
      {state.kind === 'ok' && query.trim() && matches.length > 0 && (
        <p className="doc-note">{matches.length} of {total} forms match "{query}"</p>
      )}

      {countries.map((country) => {
        const rows = forms.filter((d) => (d.country || 'Other') === country);
        const purposes = Array.from(new Set(rows.map((d) => d.purpose || 'licensure'))).sort((a, b) => purposeRank(a) - purposeRank(b));
        return (
          <section className="doc-country" key={country} id={`doc-${country.replace(/[^a-z]+/gi, '-').toLowerCase()}`}>
            <h2>{country}</h2>
            <p className="doc-count">{rows.length} document{rows.length === 1 ? '' : 's'}</p>
            {purposes.map((p) => (
              <section className="doc-group" key={p}>
                <h3>{purposeLabel(p)}</h3>
                <div className="doc-grid">
                  {rows
                    .filter((d) => (d.purpose || 'licensure') === p)
                    .sort((a, b) => a.title.localeCompare(b.title))
                    .map((d) => <Card key={d.id} doc={d} />)}
                </div>
              </section>
            ))}
          </section>
        );
      })}

      {guides.length > 0 && (
        <section className="doc-country" id="doc-guides">
          <h2>Guides and reference</h2>
          <p className="doc-count">{guides.length} document{guides.length === 1 ? '' : 's'}</p>
          <div className="doc-grid">
            {guides.slice().sort((a, b) => a.title.localeCompare(b.title)).map((d) => <Card key={d.id} doc={d} level="h3" />)}
          </div>
        </section>
      )}

      {/* The sentence states what this page can evidence and nothing it cannot. It used to say every
          address is re-checked every five hours, which is a promise about a scheduler that delivers
          about one fire in five: on 15 December the page carried a date with no time while making it.
          The stamp above names the last completed sweep to the minute, and each card carries the day
          its own facts were read, so the reader gets the fact rather than the promise. When there is
          no stamp - a manifest that does not say where its date came from prints none - the clause
          about it goes too, because a sentence pointing at a stamp nobody printed is the same fault
          one layer down. */}
      <p className="doc-note doc-foot">{stampAt
        ? 'Each card carries the day we last read that address, and the stamp above names the newest completed sweep to the minute.'
        : 'Each card carries the day we last read that address.'} A file that changes at the publisher is taken down at once and stays down until the new version has survived a whole sweep, so nothing here is offered on trust. A publisher that refuses automated checks never takes a file down; the date behind Details is the last time we did read it.</p>
    </div>
  );
};
