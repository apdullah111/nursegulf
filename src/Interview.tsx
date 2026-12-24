import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  IconAlertTriangle, IconArrowLeft, IconBook, IconCheck, IconChevronRight, IconRefresh, IconTarget, IconX,
} from '@tabler/icons-react';
import { Bank, BankState, Collection, Item, PhotoRec, accountItems, answerOf, genericItems, itemsOf, loadBank, logoHref, sortedCollections, testable, photoHref, photoSrcSet, mainPhoto, otherPhotos, photoFileHref, photoFileSrcSet, photoMaxWidth, PHOTO_FLOOR, GALLERY_FLOOR, heroMode , ensureInterviewKey, ensureInterviewKeys, onInterviewKeyReady, interviewKeyOf, hydrateInterviewKey, hasInterviewKey, correctIndexOf, gradesRight, useAccountPhase, photoTileHref, photoTileSrcSet, TILE_SIZES, TILE_SLOT } from './interview';
import { writeStore, type Store } from './progress';
import { HospitalHero } from './photos';
import { PhotoGallery } from './gallery';
import { setInterviewDescription } from './meta';
import { PrerenderedRouteBody } from './prerenderedRouteBody';
import './interview.css';

/**
 * The interview bank.
 *
 * Two ways in per hospital, which is what the owner asked for: read the questions with the
 * explanation, or test yourself one at a time. The third thing on every page is the part that keeps
 * it honest - where each item came from. An item from a published account of that hospital's
 * interview carries the source next to it; general preparation says so on its face.
 */

/** The countries in the order a nurse here looks for them; anything else follows alphabetically. */
const COUNTRY_ORDER = ['Egypt', 'Saudi Arabia', 'United Arab Emirates', 'Qatar', 'Kuwait', 'Oman', 'Bahrain', 'United Kingdom', 'Ireland', 'Germany', 'United States', 'Singapore', 'New Zealand'];

/**
 * The pathway pages, in the order the served Pathways bar lists them.
 *
 * The bar is written into the prerendered HTML for a reader without scripts, and the app replaces it
 * on mount. So with scripts on there was no route from the interview bank to a pathway page: the
 * link "Sitting the NCLEX in India" was in the file and nowhere in the DOM, and the page it names
 * answers 200. These are the same destinations, in the app's own navigation.
 */
const PATHWAY_LINKS: [string, string][] = [
  ['egypt', 'The Egyptian paperwork'],
  ['snle', 'Saudi SNLE'],
  ['nclex', 'US NCLEX-RN'],
  ['india', 'Sitting the NCLEX in India'],
];

const countryRank = (c: string) => {
  const i = COUNTRY_ORDER.indexOf(c);
  return i < 0 ? COUNTRY_ORDER.length : i;
};

type SourceRef = { kind?: 'document' | 'policy' | null; label?: string; url?: string | null };

/**
 * Where an item came from, and nothing where it came from nowhere.
 *
 * Renders when the source has a url, or when its kind says it is a policy - a local hospital rule
 * with no document behind it, which is a real provenance and must not look like a citation. A label
 * with no url and no kind is a placeholder and renders as absence: no line, no reserved space,
 * nothing, because a citation-shaped line with nothing behind it teaches a reader that the sources
 * here are decorative.
 *
 * The policy line is one text node on purpose. Mark and label in separate spans with a dot between
 * them let the separator collapse to nothing in a flex row - it shipped that way once and read
 * "Local policyControlled drugs policy". Text cannot collapse.
 */
const SourceLine = ({ source }: { source?: SourceRef | null }) => {
  if (!source) return null;
  const kind = source.kind ?? (source.url ? 'document' : null);
  if (kind === 'policy') {
    return <p className="iv-src iv-src--policy">Local policy · {source.label}</p>;
  }
  if (kind === 'document' && source.label) {
    return (
      <p className="iv-src">
        {source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a> : <span>{source.label}</span>}
      </p>
    );
  }
  return null;
};

/* What the page actually shows. The header used to count only the bank's own items, so a hospital
   with 27 reported questions and 50 items read "50 questions" over a list of 27. */
const shownQuestions = (c: Collection) =>
  itemsOf(c).length + (c.reported || []).reduce((n, g) => n + (g.questions || []).length, 0);

/* Two of the rows on the bank open with the same book, so a reader scrolling them reads the same row
   twice: one is a bank of questions and the other is a licence regime, and neither is a document.
   Each now says what it holds - a question put to you, and an authority that grants a licence - drawn
   to the set the tiles already use: a 24 box, stroke 1.7, round caps and joins, currentColor. Both
   were checked at the 24 px the tile really renders, which is where a cap over a globe collapsed
   into a lamp and a globe with meridians into a barcode. */
const GeneralGlyph = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z" />
    <path d="M10.1 9.2a2 2 0 1 1 3.6 1.1c-.6 .8 -1.7 1.1 -1.7 2.3v.2" />
    <path d="M12 14.9v.01" />
  </svg>
);
const LicensingGlyph = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l7.5 3v6c0 4.5 -3.2 8.4 -7.5 9.6c-4.3 -1.2 -7.5 -5.1 -7.5 -9.6v-6z" />
    <circle cx="12" cy="10.9" r="3.7" />
    <path d="M8.3 10.9h7.4" />
  </svg>
);

/* A hospital row shows its own mark when it has one and the book when it has none; the two general
   rows name their own subject. */
const rowGlyph = (c: Collection) =>
  c.id === 'licensing' ? LicensingGlyph : c.id === 'general' ? GeneralGlyph : null;

const Tile = ({ c, big }: { c: Collection; big?: boolean }) => {
  const Glyph = rowGlyph(c);
  return (
    <span className={big ? 'iv-tile is-lg' : 'iv-tile'}>
      {c.logo ? (
        <img src={logoHref(c)} alt="" loading={big ? 'eager' : 'lazy'} decoding="async" />
      ) : Glyph ? (
        <Glyph size={big ? 30 : 24} />
      ) : (
        <IconBook size={big ? 30 : 24} stroke={1.7} />
      )}
    </span>
  );
};


/* A hospital whose hero is its own mark rather than a photograph. A mark dropped into a picture
   slot reads as an image that failed to load, so it is not dropped anywhere: it sits on a white
   plate sized to the frame, with the hospital's name under it and one line that says what the
   visitor is looking at. That line is the whole difference between a deliberate page and a broken
   one. */
const HospitalMark = ({ c }: { c: Collection }) => (
  <figure className="iv-mark">
    <span className="iv-mark-plate">
      <img src={logoHref(c)} alt={`The ${c.name} mark`} loading="eager" decoding="async" />
    </span>
    <figcaption>
      <b>{c.name}</b>
      {/* The caption belongs to the plate directly above it, not to the gallery further down: it
          says what the image in the cover slot is, and the short line is true whether or not the
          page also carries photographs of the building below. What it must never say again is that
          the hospital publishes no usable photograph - that claim is the one that was false on 33
          live pages, and it is gone from the records rather than merely shortened here. */}
      {/* Only when the record carries a reason. The fallback used to be the bare fragment "Its own
          mark.", which on the 77 hospitals without a reason rendered as a stray line under the name -
          visible on Royale Hayat's page. A caption with only the hospital's name is honest; a
          sentence fragment is not. */}
      {(c as any).mark_reason ? <span>{(c as any).mark_reason}</span> : null}
    </figcaption>
  </figure>
);

/* A hospital on the hub: its own photograph at 4:5 with the name on a scrim, or - when it has
   no photograph of itself - the name and the city in the same 4:5 slot, in type. The slot is the
   same height either way, so a partial set of photographs never leaves a hole in the grid and
   never reflows it. No logo stands in for a photograph: a mark in a picture slot reads as a page
   that failed to load its picture, which is a worse thing to say than "no picture yet". */
const hasPhotograph = (c: Collection): boolean => {
  const main = mainPhoto(c);
  return !!main && photoMaxWidth(main.src) >= PHOTO_FLOOR;
};

const HospitalCard = ({ c, go, eager = false }: { c: Collection; go: (n: string, a?: string, m?: string) => void; eager?: boolean }) => {
  const n = itemsOf(c).length;
  /* The card says where the hospital is, and how many questions it holds only when it holds some.
     It used to say "Hiring route" in the place the other cards say "20 questions", which on a card
     with no questions read as the card admitting it had nothing. */
  const meta = [c.city, c.country, shownQuestions(c) ? `${shownQuestions(c)} questions` : ''].filter(Boolean).join(' · ');
  const main = mainPhoto(c);
  /* The tile asks a different question from the hero. The hero is the cover position, and a record
     that declares a mark keeps the mark on its page. The tile is the one picture a reader chooses a
     card by, and a card holding photographs under any name other than photos/<id>.webp was falling
     through to its mark while a card of identical shape with a cover showed a photograph: six cards
     and twenty-one photographs were hidden that way. So the tile takes the cover when there is one,
     and otherwise the widest photograph the record holds that clears the floor. */
  const widest = (c.photos || [])
    .filter((p) => p && p.src)
    .reduce<PhotoRec | null>((best, p) => (!best || photoMaxWidth(p.src) > photoMaxWidth(best.src) ? p : best), null);
  /* The cover wins on the tile, whatever else the record declares. A record that declares a mark
     keeps it on its own page hero; on the wall a real frame of the building is worth more to a
     reader than a mark already carried on the page behind it. Failing a cover, the tile takes the
     widest photograph the record holds that clears the floor, and failing that it shows the mark. */
  const shown =
    main && photoMaxWidth(main.src) >= PHOTO_FLOOR
      ? main
      : widest && photoMaxWidth(widest.src) >= PHOTO_FLOOR
        ? widest
        : null;
  /* What the plate prints under the mark, and only what the record holds: the question count, the
     bed count when one is stated, the first clause of an accreditation when one is recorded, and
     the general-set note for a card that is not one hospital's. No field, no line. */
  const plateExtra = c as unknown as { beds_display?: string; accreditation?: { label?: string } };
  const plateBits: string[] = [];
  if (shownQuestions(c)) plateBits.push(`${shownQuestions(c)} questions`);
  if (c.kind === 'general') plateBits.push('general, not one hospital');
  if (plateExtra.beds_display) plateBits.push(String(plateExtra.beds_display));
  if (plateExtra.accreditation && plateExtra.accreditation.label) {
    const clause = String(plateExtra.accreditation.label).split(';')[0].trim();
    plateBits.push(clause.length > 40 ? `${clause.slice(0, 39).trimEnd()}…` : clause);
  }
  const plateFacts = plateBits.join(' · ');
  return (
    <button className="ph-tile ui-card" data-mark={c.id} onClick={() => go('interview', c.id)}>
      {shown ? (
        <>
          <span className="ph-shot">
            {/* The tile asks for the tile's own files: 350w and 700w, AVIF first, WebP for a browser
                without it, and the two candidates are the 1x and 2x of the slot rather than the
                photograph's full width. The <img> carries the slot's shape so the box is reserved
                before the file arrives, and only the first screen of tiles is fetched eagerly. */}
            <picture>
              <source type="image/avif" srcSet={photoTileSrcSet(shown.src, 'avif')} sizes={TILE_SIZES} />
              <source type="image/webp" srcSet={photoTileSrcSet(shown.src, 'webp')} sizes={TILE_SIZES} />
              <img
                className="ph-img"
                src={photoTileHref(shown.src, 350, 'webp')}
                width={TILE_SLOT.width}
                height={TILE_SLOT.height}
                alt={shown.alt || c.name}
                loading={eager ? 'eager' : 'lazy'}
                fetchPriority={eager ? 'high' : 'auto'}
                decoding="async"
              />
            </picture>
          </span>
          <span className="ph-scrim">
            <span className="ph-name">{c.name}</span>
            <span className="ph-city">{meta}</span>
          </span>
        </>
      ) : null}
      {/* A card whose hero is its own mark: the same slot, composed. The mark sits on a white plate
          sized to the slot with the name and the meta under it, so a grid holding both kinds reads
          as a directory rather than as some cards whose photographs failed. */}
      {shown ? null : heroMode(c) === 'mark' ? (
        <>
          <span className="ph-shot ph-shot--mark">
            <span className="ph-mark-plate"><img className="ph-mark" src={logoHref(c)} alt="" loading="lazy" decoding="async" /></span>
            <span className="ph-mark-txt">
              <span className="ph-name">{c.name}</span>
              <span className="ph-mark-facts">
                <span>{[c.city, c.country].filter(Boolean).join(' · ')}</span>
                {plateFacts ? <span>{plateFacts}</span> : null}
              </span>
            </span>
          </span>
        </>
      ) : null}
    </button>
  );
};

/* The note a general row prints after its count. The licensing row said what it was not, in the
   same words as the general row above it; it says what it is for instead. */
const CARD_NOTE: Record<string, string> = {
  licensing: "the same exam under each country's rules",
};

const Card = ({ c, go }: { c: Collection; go: (n: string, a?: string, m?: string) => void }) => {
  const n = itemsOf(c).length;
  const shown = shownQuestions(c);
  /* Both non-hospital rows are kind 'general', so both printed the general set's own note: true of
     the first row, and on the second it repeated the first row's words and left the two reading as
     the same thing twice. A row can say what it is for instead of what it is not. */
  const meta = c.kind === 'general'
    ? `${shown} questions · ${CARD_NOTE[c.id] ?? "general, not one hospital's"}`
    : [c.city, shown ? `${shown} questions` : 'Hiring route'].filter(Boolean).join(' · ');
  return (
    <button className="iv-card" onClick={() => go('interview', c.id)}>
      <Tile c={c} />
      <span className="iv-card-txt">
        <span className="iv-name">{c.name}</span>
        <span className="iv-meta">{meta}</span>
      </span>
      <IconChevronRight size={17} stroke={2} className="iv-card-go" />
    </button>
  );
};

/* The model answer for each question on screen comes from the account database, one item at a
   time; the component re-renders when it lands. */
function useInterviewKeys(items: any[]) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const ids = items.map((i) => interviewKeyOf(i)).join('|');
  /* The objects this hook fetched a key for are not the objects the next render prints: itemsOf()
     rebuilds every item through shuffleCollection on each render. So re-rendering on arrival was not
     enough - the card came back with a fresh object holding nothing, answerOf() returned an empty
     string and the explanation the fetch had already paid for was thrown away. Every one of the 24
     cards on /interview/general/ rendered an empty .iv-answer for exactly this reason. Re-apply the
     cached keys to the current objects before bumping. */
  const latest = useRef(items);
  latest.current = items;
  useEffect(() => onInterviewKeyReady(() => {
    ensureInterviewKeys(latest.current);
    bump();
  }), []);
  /* One request for the page's keys is the page's job, not each card's: this hook runs once per
     card, so calling the batch endpoint here asked for a batch of one, fifty times. The card asks
     for its own key only, and the batch call below marks them pending so this costs nothing. */
  useEffect(() => {
    /* Children mount before their parent, so this effect runs before the page's batch call. It used
       to fire one request per card at that moment, which then left the page's batch with nothing to
       ask for: the served page made fifty ng_reveal calls and never one ng_reveal_many. Deferring a
       tick lets the page's batch register itself as each item's pending request, and the cards' asks
       then return that promise instead of firing. */
    /* Only items whose payload is thin are asked for. The served bank carries the explanation and the
       grounds for every item, so a card in read mode has everything it renders and the key would only
       be a second copy of it - and signed out that call answers 401, which is a console full of
       refusals for a call that buys nothing. A thin payload still asks, which is what the batch is
       for. */
    const thin = items.filter((i) => !(i && (i.why || i.judgment)));
    const t = setTimeout(() => { thin.forEach((i) => ensureInterviewKey(i)); }, 0);
    return () => clearTimeout(t);
  }, [ids]);
}

/* ------------------------------------------------------------------ read */

const QuestionCard = ({ item, index, sources = true }: { item: Item; index: number; sources?: boolean }) => {
  useInterviewKeys([item]);
  /* The card renders the item it was handed, and that object is rebuilt on every render, so the key
     has to be put back on it here rather than only when it arrived. */
  hydrateInterviewKey(item);
  /* No gate sentence in read mode. Read mode is the free half of what the pages promise: the
     questions with the explanation, no account. The card used to draw "The answer to this question
     is served to an account..." whenever the key had not arrived, and on a hospital page that
     sentence sat directly above the reasoning paragraph that gives the answer away - copy that
     contradicted the page two lines later. Signed out, the reasoning is the product here, so the
     card prints what it has and says nothing about accounts. The test is where an account is asked
     for, and its own prompt is unchanged. */
  const answerText = answerOf(item);
  return (
  <article className="iv-q">
    <h3 className="iv-prompt">
      <span className="iv-qn">{index + 1}</span>
      {item.prompt}
    </h3>
    {answerText ? <p className="iv-answer">{answerText}</p> : null}
    {item.why ? <p className="iv-why">{item.why}</p> : null}
    {item.judgment ? <p className="iv-grounds">{item.judgment}</p> : null}
    {sources ? <SourceLine source={item.source} /> : null}
    {sources && !item.source && item.no_source_note ? <p className="iv-grounds">{item.no_source_note}</p> : null}
  </article>
  );
};

/* The questions a candidate was actually asked here, in the order they were reported, each one
   followed by the bank item that answers it where the bank has one. The answer opens in place: a
   reader comparing a hospital's list against the bank should not lose their place, and the item
   that answers a hospital's question often sits in another collection's set. */
const ReportedQuestions = ({ c }: { c: Collection }) => {
  const groups = (c.reported || [])
    .map((g) => ({
      title: String(g.title || '').trim(),
      questions: (g.questions || []).filter((q) => String(q?.text || '').trim()),
    }))
    .filter((g) => g.questions.length);
  if (!groups.length) return null;
  return (
    <div className="iv-asked">
      {groups.map((g, gi) => (
        <div className="iv-asked-g" key={g.title || `group-${gi}`}>
          {g.title ? <h2 className="iv-asked-h">{g.title}</h2> : null}
          <ol className="iv-asked-list">
            {g.questions.map((q, qi) => (
              <li className="iv-asked-q" key={`${gi}-${qi}`}>
                {q.text}
                {/* The written answer sits under the question, unlabelled: no heading, no tag, no
                    source line, nothing that turns it into a citation. A question with no answer
                    yet renders as the question alone rather than an empty frame. */}
                {q.answer ? <span className="iv-asked-model">{q.answer}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
};

const Read = ({ c, find }: { c: Collection; find: (id: string) => Item | undefined }) => {
  const accounts = accountItems(c);
  const generic = genericItems(c);
  /* No interview page prints a source line, a citation, or a line about where the page came from.
     Provenance stays in the bank and in the credits ledger. A reader is there for the questions. */
  const cite = false;
  /* A note arrives either as a string or as {text, source}. Both render; anything with no
     text is dropped, so an empty value can never leave a heading standing over a blank
     paragraph - and the fallback line below is chosen from what actually rendered. */
  const reports = (Array.isArray(c.notes) ? c.notes : [])
    .map((r: any) => (typeof r === 'string'
      ? { text: r.trim(), source: undefined as any }
      : { text: String(r?.text ?? '').trim(), source: r?.source }))
    .filter((r) => r.text);
  return (
    <>
      {/* What the questions on this page are for, said once and said plainly. The bank carries a
          framing label for some hospital collections and a finding sentence for others, and the
          page rendered neither - so an item filed under a hospital's name read as that hospital's
          own question, which a clinical MCQ invites far more than a conversation question does.
          The bank's `framing.labelled` is deliberately NOT printed above it: the same field carries
          "General preparation." on some collections and "Third-party notes" on others, where it
          describes where the page's facts came from rather than what the questions are, so printing
          it here would put a provenance label over a sentence about questions and create exactly
          the misreading this block exists to remove. One sentence, true on every hospital page:
          the questions are written for preparation, and none is published by the hospital as its
          own question list. It claims neither more nor less than that, so it cannot overclaim for
          the collections whose bank record is a bare count. */}
      {c.kind === 'hospital' && (itemsOf(c).length > 0 || (c.reported?.length ?? 0) > 0) ? (
        <section className="iv-block iv-frame">
          <p className="iv-frame-note">
            Practice questions to help you prepare for this hospital's interview.
            {/* The provenance clause is conditional because the claim is not true everywhere. An item
                whose origin is "account" is a question someone reported being asked here, so on a
                collection carrying one, the page says so. On a collection where every item is
                "generic" there is nothing to report and the sentence stops at its purpose. It never
                says the hospital published these questions, and it never claims the page shows a
                source line, because interview pages render none by design. */}
            {accountItems(c).length > 0
              ? ' Some of these questions were reported from this hospital\'s interview.'
              : ''}
          </p>
        </section>
      ) : null}
      {c.hiring && (c.hiring.lines?.length || c.hiring.source) ? (
        <section className="iv-block">
          <h2>How they hire</h2>
          <ul className="iv-route">
            {(c.hiring.lines || []).map((line) => <li key={line}>{line}</li>)}
          </ul>
          {c.hiring_checked_at ? (
            <p className="iv-hiring-date">
              Vacancies as listed on{' '}
              {new Date(c.hiring_checked_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          ) : null}
          {cite ? <SourceLine source={c.hiring.source} /> : null}
        </section>
      ) : null}

      {/* Nothing empty: a hospital with nothing reported shows no section at all. The apology
          line that used to stand here was an empty state wearing a sentence, and a page that has
          nothing to show does not explain itself instead. */}
      {c.kind === 'hospital' && (accounts.length || reports.length || (c.reported || []).length) ? (
        <section className="iv-block">
          <ReportedQuestions c={c} />
          {reports.map((r) => (
            <div className="iv-report" key={r.text}>
              <p>{r.text}</p>
              {cite ? <SourceLine source={r.source} /> : null}
            </div>
          ))}
          {accounts.map((item, i) => <QuestionCard item={item} index={i} key={item.id} sources={cite} />)}
        </section>
      ) : null}

      {c.kind !== 'hospital' && (c.reported || []).length ? (
        <section className="iv-block">
          <ReportedQuestions c={c} />
        </section>
      ) : null}

      {generic.length ? (
        <section className="iv-block">
          <h2>{c.kind === 'hospital' ? 'General preparation for this job' : 'The questions'}</h2>
          {c.kind === 'hospital' ? (
            <p className="iv-tagline">General clinical preparation that applies to any hospital.</p>
          ) : null}
          {generic.map((item, i) => <QuestionCard item={item} index={i} key={item.id} sources={cite} />)}
        </section>
      ) : null}
    </>
  );
};

/* ------------------------------------------------------------------ test */

const Test = ({ c, go, store, setStore }: { c: Collection; go: (n: string, a?: string, m?: string) => void; store: Store; setStore: (s: Store) => void }) => {
  const items = useMemo(() => testable(c), [c]);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState(false);
  /* Set when the item's key did not arrive, which is the only way this test cannot grade: the
     correct option lives in the account database, not in the served bank. The answer is not marked
     in that case, so a signed-out reader is never told they were wrong when nobody checked. */
  const [noKey, setNoKey] = useState(false);
  /* Told before the click, not after it. The options stay visible and answerable; what a signed-out
     reader must not meet is a control that does nothing and explains nothing. */
  const accountPhase = useAccountPhase();
  const top = useRef<HTMLDivElement>(null);
  /* Only the question on screen is asked for, so a test costs one request per question. */
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onInterviewKeyReady(() => refresh()), []);
  const shown = items[at];
  useEffect(() => { if (shown) ensureInterviewKey(shown); }, [shown && interviewKeyOf(shown)]);

  const reset = useCallback(() => { setAt(0); setPicked(null); setRight(0); setDone(false); }, []);

  const next = useCallback(() => {
    if (at + 1 >= items.length) { setDone(true); return; }
    setAt(at + 1);
    setPicked(null);
    if (top.current) top.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [at, items.length]);

  if (!items.length) {
    return <p className="iv-plain">This set has no questions with options to test yourself on yet. Read them instead.</p>;
  }

  if (done) {
    const pct = Math.round((right / items.length) * 100);
    return (
      <section className="iv-result">
        <p className="iv-score">{right} / {items.length}</p>
        <p className="iv-result-line">{pct}% right. Every answer above is explained, so read the ones you missed.</p>
        <div className="iv-result-actions">
          <button className="btn s" onClick={reset}>Test again</button>
          <button className="btn s ghost" data-browse="" onClick={() => go('interview', c.id, 'read')}>Read the answers</button>
        </div>
      </section>
    );
  }

  const item = items[at];
  hydrateInterviewKey(item);
  const answered = picked !== null;
  const ok = answered && gradesRight(item, picked as number);

  return (
    <section className="iv-test" ref={top}>
      <div className="iv-progress">
        <span>Question {at + 1} of {items.length}</span>
        <span className="iv-bar"><i style={{ width: `${((at + (answered ? 1 : 0)) / items.length) * 100}%` }} /></span>
      </div>

      <h2 className="iv-prompt is-test">{item.prompt}</h2>

      {accountPhase === 'out' ? (
        <p className="iv-plain iv-signin-note" data-signin-note="">
          Testing yourself needs an account: the answers are not in the page, they come back from your
          account when you sign in. Reading the case is free.{' '}
          <button
            type="button"
            className="btn s"
            onClick={() => {
              const a = (window as any).NurseGulfAuth;
              if (a && a.open) { a.open('signin'); return; }
              const load = (window as any).__ngLoadAuth;
              if (load) load().then(() => { const b = (window as any).NurseGulfAuth; if (b && b.open) b.open('signin'); });
            }}
          >
            Sign in
          </button>
        </p>
      ) : null}

      <div className="iv-options">
        {(item.options || []).map((opt, i) => {
          const state = !answered ? '' : i === correctIndexOf(item) ? ' is-right' : i === picked ? ' is-wrong' : ' is-dim';
          return (
            <button
              key={opt}
              className={'iv-opt' + state}
              disabled={answered}
              onClick={async () => {
                /* The correct option is not in the served bank - it comes back from the account
                   database, so the verdict waits for it. Then the answer is written into the same
                   store, and pushed through the same sync path, that the practice items use: before
                   this, an interview answer was never recorded anywhere, so a reader's interview
                   progress did not exist. The key is the collection-qualified id, the same id the
                   answer for this item is served under. */
                await ensureInterviewKey(item);
                if (!hasInterviewKey(item)) { setNoKey(true); return; }
                setNoKey(false);
                const right = gradesRight(item, i);
                const at = Date.now();
                const next: Store = {
                  ...store,
                  answers: { ...store.answers, [interviewKeyOf(item)]: { ok: right, at, pick: i } },
                };
                writeStore(next);
                setStore(next);
                const auth = (typeof window !== 'undefined' && (window as any).NurseGulfAuth) || null;
                if (auth && typeof auth.pushNow === 'function') {
                  try { await auth.pushNow(); } catch (e) { /* the next answer retries the save */ }
                }
                setPicked(i);
                if (right) setRight((n) => n + 1);
              }}
            >
              {/* The letter stays, and the mark joins it. The mark used to replace the letter, so the
                  two options a reader most needs to re-read after answering - the one they picked and
                  the right one - were the only two without a label. */}
              <span className="iv-opt-mark">
                <span className="iv-opt-letter">{String.fromCharCode(65 + i)}</span>
                {answered && i === correctIndexOf(item) ? <IconCheck size={14} stroke={2.4} /> : null}
                {answered && i === picked && i !== correctIndexOf(item) ? <IconX size={14} stroke={2.4} /> : null}
              </span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
      {noKey ? (
        <p className="iv-plain">The answer key did not arrive, so this one was not marked. Sign in, then answer it again.</p>
      ) : null}

      {answered ? (
        <div className={ok ? 'iv-feedback is-ok' : 'iv-feedback is-no'} aria-live="polite">
          <p className="iv-verdict">{ok ? 'Correct' : `Not quite. The answer is: ${answerOf(item)}`}</p>
          {item.why ? <p className="iv-why">{item.why}</p> : null}
          {item.judgment ? <p className="iv-grounds">{item.judgment}</p> : null}
          <button className="btn s" onClick={next}>{at + 1 >= items.length ? 'See the result' : 'Next question'}</button>
        </div>
      ) : null}
    </section>
  );
};

/* ------------------------------------------------------------------ page */

const CollectionPage = ({ c, go, mode, find, store, setStore }: { c: Collection; go: (n: string, a?: string, m?: string) => void; mode?: string; find: (id: string) => Item | undefined; store: Store; setStore: (s: Store) => void }) => {
  /* A set with no question the test can ask gets no Test yourself tab at all. The tab used to be
     offered on every page and answered with "This set has no questions with options to test
     yourself on yet" - a refusal where the page had promised a mode. Only three of the bank's 71
     collections carry items with options; the rest carry reported questions and no options, so
     there is nothing to ask and nothing to offer. Read stays everywhere. */
  const testCount = testable(c).length;
  /* One request for the whole page's keys. Every card below asks for its own key, and this marks
     them all pending before the cards mount, so a fifty-question collection is one POST rather than
     fifty - the thing the batch endpoint exists for. */
  const keyIds = (c.items || []).map((i: any) => interviewKeyOf(i)).join('|');
  useEffect(() => {
    /* Same rule one level up: ask for the whole page's keys only for the items the payload left thin. */
    const thin = (c.items || []).filter((i: any) => !(i && (i.why || i.judgment)));
    if (thin.length) ensureInterviewKeys(thin);
  }, [c.id, keyIds]);
  const tab = mode === 'test' && testCount > 0 ? 'test' : 'read';
  const n = itemsOf(c).length;
  /* The head a visitor ends up with carries the same numbers the page renders: the count comes from
     the collection in hand, not from a token nobody filled. */
  useEffect(() => {
    const asked = (c.reported || []).reduce((t, g) => t + (g.questions || []).filter((q) => String(q?.text || '').trim()).length, 0);
    const answered = (c.reported || []).reduce((t, g) => t + (g.questions || []).filter((q) => String(q?.answer || '').trim()).length, 0);
    setInterviewDescription(c.id, itemsOf(c).length + asked, answered, asked > 0);
  }, [c]);
  /* A photograph is used only when the file on disk is wide enough to fill the slot without
     stretching. Below that the page is type only, with no hero and no strip. */
  const wide = (p: PhotoRec, floor: number) => photoMaxWidth(p.src) >= floor;
  const main = (() => { const p = mainPhoto(c); return p && wide(p, PHOTO_FLOOR) ? p : null; })();
  const inside = otherPhotos(c).filter((p) => wide(p, GALLERY_FLOOR));
  /* A record with exactly one usable photograph used to get no gallery at all: the photograph was
     spent on the hero and there was nothing left for the frame. It now goes into the frame and the
     frame takes the hero's place, so the page opens on the photograph and never shows it twice. */
  const single = main && inside.length === 0 ? main : null;
  return (
    <div className="iv-wrap">
      <button className="iv-back" onClick={() => go('interview')}>
        <IconArrowLeft size={16} stroke={2} /> All hospitals
      </button>

      {c.photo && !main && heroMode(c) !== 'mark' ? (
        <figure className="iv-photo">
          <img
            src={photoHref(c)}
            srcSet={photoSrcSet(c)}
            sizes="(min-width: 1080px) 900px, (min-width: 720px) 660px, 100vw"
            width={1200}
            height={1500}
            alt={`${c.name}`}
            loading="eager"
            decoding="async"
            onLoad={(e) => {
              /* Same rule as the hero below: the frame takes the photograph's own shape, clamped, so the
                 picture spans the card instead of sitting in a 4:5 mat with empty surface either side. */
              const im = e.currentTarget;
              const r = im.naturalWidth / (im.naturalHeight || 1);
              const fig = im.parentElement;
              if (!r || !fig) return;
              fig.style.setProperty('--iv-ph-ar', Math.min(16 / 9, Math.max(3 / 4, r)).toFixed(4));
            }}
          />
        </figure>
      ) : null}

      {heroMode(c) === 'mark' ? <HospitalMark c={c} /> : null}

      {single ? <PhotoGallery photos={[single]} name={c.name} /> : null}

      {main && !single ? (
        <HospitalHero
          src={photoFileHref(main.src, 640)}
          srcSet={photoFileSrcSet(main.src)}
          sizes="(min-width: 1140px) 1062px, calc(100vw - 42px)"
          alt={main.alt || c.name}
          maxWidth={photoMaxWidth(main.src)}
        />
      ) : null}

      <header className="iv-hero">
        <Tile c={c} big />
        <div className="iv-hero-txt">
          <h1>{c.name}</h1>
          <p className="iv-sub">
            {[c.city, c.country, shownQuestions(c) ? `${shownQuestions(c)} questions` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>

      {/* A hospital card with no questions said nothing about it: the page rendered as a profile
          with a gallery and stopped, so a reader could not tell a hospital nobody has written up
          from a page that had failed to load its questions. The line is derived from the record
          rather than stored on it, so it appears on every card that lands without questions and
          cannot be forgotten on the next one. Gated on the card being a hospital: the two
          non-hospital collections with no questions would get a sentence about a hospital. */}
      {c.kind === 'hospital' && shownQuestions(c) === 0 ? (
        <p className="iv-plain">
          There are no interview questions for this hospital yet. This page carries what the hospital publishes about itself.
        </p>
      ) : null}

      {c.profile ? <p className="iv-lede">{c.profile}</p> : null}

      {/* The facts the roster holds and the page used to keep to itself: the hospital's own capacity,
          the year it opened, and the published listing it appears in. Prose keeps its place - a
          card that already says its size in a sentence still says it, and this line adds the figure
          beside it rather than replacing the sentence. */}
      {(c.bed_count || c.opening_year || (c.listed && c.listed.url)) ? (
        <p className="iv-facts">
          {c.bed_count ? <span className="iv-fact"><span className="iv-fact-k">Capacity</span> {c.bed_count}</span> : null}
          {c.opening_year ? <span className="iv-fact"><span className="iv-fact-k">Opened</span> {c.opening_year}</span> : null}
          {c.listed && c.listed.url ? (
            <a className="iv-fact iv-fact-link" href={c.listed.url} target="_blank" rel="noopener noreferrer">
              {c.listed.label || 'The hospital on its own site'}
            </a>
          ) : null}
        </p>
      ) : null}

      {inside.length ? <PhotoGallery photos={inside} name={c.name} /> : null}

      {c.note ? <p className="iv-note">{c.note}</p> : null}
      {testCount > 0 ? (
        <div className="iv-switch" role="tablist" aria-label="How to use this set">
          <button
            role="tab"
            data-browse=""
            aria-selected={tab === 'read'}
            className={'iv-switch-btn' + (tab === 'read' ? ' on' : '')}
            onClick={() => go('interview', c.id, 'read')}
          >
            <IconBook size={16} stroke={1.9} /> Read
          </button>
          <button
            role="tab"
            aria-selected={tab === 'test'}
            className={'iv-switch-btn' + (tab === 'test' ? ' on' : '')}
            onClick={() => go('interview', c.id, 'test')}
          >
            <IconTarget size={16} stroke={1.9} /> Test yourself
          </button>
        </div>
      ) : null}

      {tab === 'read' && testCount > 0 ? (
        <p className="iv-switch-note">Reading the answers is free. Test yourself needs an account.</p>
      ) : null}

      {/* /interview/<id>/test/ answers 200 on a hospital with no test questions, and this line used to
          render the read page in place of the test with nothing said - a silent substitution, which is
          the one thing a page must not do with a reader who asked for something specific. It says so
          now, and the reading page underneath is the honest fallback. */}
      {tab === 'test' && testCount === 0 ? (
        <p className="iv-plain iv-notest">There are no test questions for this hospital yet. Everything below is the reading page.</p>
      ) : null}
      {tab === 'test' && testCount > 0 ? <Test c={c} go={go} store={store} setStore={setStore} /> : <Read c={c} find={find} />}
    </div>
  );
};

/* ------------------------------------------------------------------ hub */

/* The store is passed in by the app so an interview answer lands in the same saved progress the
   practice items use. The prerendered pages have no store of their own, so it defaults to an empty
   one there rather than being required. */
const EMPTY_STORE: Store = { track: 'nclex' as any, answers: {}, mocks: [], mistakes: {} };

export const Interview = ({
  initial, go, id, mode, store = EMPTY_STORE, setStore = () => {},
}: {
  initial?: Bank;
  go: (n: string, a?: string, m?: string) => void;
  id?: string;
  mode?: string;
  store?: Store;
  setStore?: (s: Store) => void;
}) => {
  const [state, setState] = useState<BankState>(initial ? { kind: 'ok', bank: initial } : { kind: 'loading' });

  useEffect(() => {
    let alive = true;
    loadBank().then((next) => {
      if (!alive) return;
      /* The build's snapshot is what the served HTML carries; a live fetch replaces it when it
         answers, so an edit to bank.json shows up without a rebuild. */
      if (next.kind === 'ok' || !initial) setState(next);
    });
    return () => { alive = false; };
  }, [initial]);

  const bank = state.kind === 'ok' ? state.bank : null;
  /* One index over every collection, so a hospital's reported question can open the answer that
     lives in another hospital's set. Built once per bank load, not once per question. */
  const find = useMemo(() => {
    const byId = new Map<string, Item>();
    for (const col of bank?.collections || []) for (const it of col.items || []) byId.set(it.id, it);
    return (itemId: string) => byId.get(itemId);
  }, [bank]);
  const list = useMemo(() => (bank ? sortedCollections(bank) : []), [bank]);
  const current = id ? list.find((c) => c.id === id) : undefined;

  if (id && bank && !current) {
    return (
      <div className="iv-wrap">
        <button className="iv-back" onClick={() => go('interview')}>
          <IconArrowLeft size={16} stroke={2} /> All hospitals
        </button>
        <p className="iv-plain">There is no hospital at that address.</p>
      </div>
    );
  }

  if (current) return <CollectionPage c={current} go={go} mode={mode} find={find} store={store} setStore={setStore} />;

  /* THE PRERENDERED PAGE STAYS UNTIL THE BANK ARRIVES (24 Dec 2026). The served HTML carries the
     whole index - header and hospital grid - and the shell shows it while this route's chunk
     loads. The moment the chunk landed this branch replaced it with one line, "Loading the bank…",
     so the page a reader was already reading vanished and came back only when the bank arrived:
     measured on a throttled 390 at 1.78 s on screen, gone at 2.02 s, real page back at 5.47 s, and
     the lede that had already been painted never became the largest paint because it was removed
     before it could be. So the loading branch shows the same prerendered body instead. The reader
     keeps the page it was reading, and the live render replaces it with the same markup. An in-app
     navigation has no captured body for the new path, so that case keeps the one-line state. */
  if (state.kind === 'loading') {
    return (
      <PrerenderedRouteBody
        fallback={<div className="iv-wrap"><p className="iv-plain">Loading the bank…</p></div>}
      />
    );
  }
  if (state.kind === 'missing') {
    return <div className="iv-wrap"><p className="iv-plain">The bank has not been published yet.</p></div>;
  }
  if (state.kind === 'error') {
    return (
      <div className="iv-wrap">
        <p className="iv-plain"><IconAlertTriangle size={15} stroke={1.9} /> {state.detail}</p>
        <button className="btn s" onClick={() => { setState({ kind: 'loading' }); loadBank().then(setState); }}>
          <IconRefresh size={15} stroke={2} /> Try again
        </button>
      </div>
    );
  }

  const general = list.filter((c) => c.kind === 'general');
  /* Three hospitals publish a hiring process and no questions at all. Their pages are honest and
     useful once the title says so, but listing them under "what each hospital asks at interview"
     promises questions and delivers a recruitment route - the same false promise as the old titles,
     one click earlier. They keep their URLs, their pages and their sitemap entries; they are only
     kept out of this index until they carry a question. */
  const NO_QUESTIONS_YET = new Set(['royale-hayat-hospital', 'kuwait-hospital', 'al-seef-hospital']);
  const hospitals = list.filter((c) => c.kind !== 'general' && !NO_QUESTIONS_YET.has(c.id));
  const countries = Array.from(new Set(hospitals.map((c) => c.country || 'Other')))
    .sort((a, b) => countryRank(a) - countryRank(b) || a.localeCompare(b));

  return (
    <div className="iv-wrap">
      <header className="iv-head">
        <span className="iv-kicker">Interview bank</span>
        <h1>What each hospital asks at interview</h1>
        <p className="iv-lede">
          Interview practice by hospital, one set per hospital, and the general sets that apply
          anywhere.
        </p>
      </header>

      <nav className="iv-pathways" aria-label="Pathways">
        <button className="btn s" onClick={() => go('pathways')}>Pathways</button>
        {PATHWAY_LINKS.map(([id, label]) => (
          <button key={id} className="btn s" onClick={() => go('pathway', id)}>{label}</button>
        ))}
      </nav>

      {general.length ? (
        <section className="iv-country">
          <div className="iv-grid">
            {general.map((c) => <Card c={c} go={go} key={c.id} />)}
          </div>
        </section>
      ) : null}

      {countries.map((country, ci) => (
        <section className="iv-country" key={country}>
          <h2 className="iv-country-name">{country}</h2>
          <div className="iv-grid">
            {hospitals
              .filter((c) => (c.country || 'Other') === country)
              .slice()
              .sort((a, b) => Number(hasPhotograph(b)) - Number(hasPhotograph(a)))
              /* Eager means "above the fold on the first screen", and the wall is one grid per
                 country, so a per-grid index made the first two tiles of all thirteen countries
                 eager: twenty-five photographs fetched during parse, on a wall whose whole point is
                 that only the first screen arrives up front. Only the first grid's first two are
                 above the fold. */
              .map((c, i) => <HospitalCard c={c} go={go} key={c.id} eager={ci === 0 && i < 2} />)}
          </div>
        </section>
      ))}
    </div>
  );
};
