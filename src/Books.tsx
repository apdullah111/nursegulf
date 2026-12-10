import React, { useMemo, useState } from 'react';
import { IconDownload, IconSearch, IconX } from '@tabler/icons-react';
import { BOOKS, CATS, Book, bookUrl } from './books';
import './books.css';

/**
 * The open nursing library.
 *
 * Cards carry what a reader needs to decide before spending 40 MB of a phone bundle on a book:
 * who published it, which edition and year, who wrote it, how many pages, how big the file is, and
 * the licence. The filters are the categories a nurse actually thinks in.
 */
function BookCard({ b }: { b: Book }) {
  const tags = b.categories
    .map((c) => CATS.find((x) => x.key === c)?.label)
    .filter(Boolean) as string[];
  return (
    <article className="books-card">
      <h3 className="books-title">{b.title}</h3>
      <p className="books-pub">{b.publisher}</p>
      <p className="books-meta">Edition {b.edition}{b.year ? ` · ${b.year}` : ''} · {b.pages.toLocaleString('en-GB')} pages</p>
      <p className="books-authors">{b.authors}</p>
      <p className="books-purpose">{b.purpose}</p>
      <div className="books-facts">
        <span className="books-size">{b.mb.toFixed(1)} MB</span>
        <span className={'books-lic' + (b.licence.includes('NC') ? ' nc' : '')}>{b.licence}</span>
        {tags.map((t) => <span key={t} className="tag">{t}</span>)}
      </div>
      <a className="btn p books-dl" href={bookUrl(b)}>
        <IconDownload size={16} stroke={2} />Download PDF
      </a>
      <a className="books-alt" href={b.download} target="_blank" rel="noreferrer">
        Or the publisher&rsquo;s own copy
      </a>
    </article>
  );
}

export function Books() {
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return BOOKS
      .filter((b) => cat === 'all' || b.categories.includes(cat))
      .filter((b) => !needle || `${b.title} ${b.publisher} ${b.authors}`.toLowerCase().includes(needle));
  }, [cat, q]);

  const mb = Math.round(shown.reduce((s, b) => s + b.mb, 0));

  return (
    <section className="books">
      <div className="ui-head">
        <h1 className="ui-title">Open Nursing Library</h1>
        <p className="ui-lede">
          Complete nursing books, free to download, one click, no account. Every title is openly
          licensed and its licence is on the card. Publisher textbooks are not here, because they
          cannot be redistributed.
        </p>
      </div>

      <div className="jobs-meta">
        <span className="tag teal">
          {shown.length === BOOKS.length
            ? `${BOOKS.length} books · ${mb.toLocaleString('en-GB')} MB`
            : `${shown.length} of ${BOOKS.length} books · ${mb.toLocaleString('en-GB')} MB`}
        </span>
      </div>

      <div className="books-filters" data-browse>
        <label className="jobs-field jobs-field-kw">
          <IconSearch size={16} stroke={1.9} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by title, author or publisher"
            aria-label="Search books"
          />
          {q && (
            <button className="jobs-clear" onClick={() => setQ('')} aria-label="Clear search">
              <IconX size={14} stroke={2.2} />
            </button>
          )}
        </label>
        <div className="books-chips" role="group" aria-label="Category">
          <button className={'fund-pill full' + (cat === 'all' ? ' on' : '')} onClick={() => setCat('all')}>
            All books
          </button>
          {CATS.map((c) => (
            <button
              key={c.key}
              className={'fund-pill' + (cat === c.key ? ' on' : '')}
              onClick={() => setCat(c.key)}
              aria-pressed={cat === c.key}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="books-grid">
        {shown.map((b) => <BookCard key={b.slug} b={b} />)}
      </div>

      {!shown.length && (
        <p className="ui-note" role="status">
          No book matches that. Clear the search or choose All books to see the other {BOOKS.length - 1}.
        </p>
      )}

      <p className="ui-note books-foot">
        CC BY lets you reuse and adapt with credit. CC BY-NC and CC BY-NC-SA add a non-commercial
        condition, so those books are offered for personal study and teaching. Files are served
        unmodified, with the publisher&rsquo;s own text and attribution intact.
      </p>
    </section>
  );
}
