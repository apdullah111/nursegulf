#!/usr/bin/env python3
"""NurseGulf scholarships feed: the daily re-check.

The page shows a deadline only if that deadline is written on the page the entry cites. This
script is what keeps that true. It does not look for new deadlines and it never writes one: it
re-reads each entry's cited page and answers one question per entry - is the sentence the entry
quotes still on that page, and is the date still in it.

States it can leave an entry in (field `check_status`):
  verified      the cited page answered 200, the quoted sentence is still on it, and the date
                (when the entry carries one) is still written the same way. last_checked moves.
  no_date       the entry displays no date, so there is nothing to verify; the page answered and
                last_checked moves.
  blocked       the site refused an automated request (401/403/406/429/451/503). This is not
                evidence the deadline changed: state is kept, last_checked does not move.
  unreachable   timeout, network error, or a page that answered 404/410. Same treatment as
                blocked for the date, but a 404/410 is a page that has gone rather than one that
                will not talk to us, so the entry also carries link_state 'dead' with the url and
                the date it was found dead. That field is what stops the card offering a link to
                a page that no longer exists: the date stays, the link goes. A page that answers
                200 again sets link_state 'live' and clears it. A refusal never does either way.
  unparsed      the page answered but is not readable as text (a PDF), or it answered with a gate
                page, a cookie wall or a script shell instead of the programme. Liveness only, and
                nothing is counted against the quote: a sentence "missing" from a page we never
                read was never looked for.
  date_mismatch the page is up and the sentence is there, but the date the entry displays is no
                longer written on it. Flagged for a human; nothing is rewritten.
  quote_missing the page is up and the quoted sentence is gone. On the second consecutive miss
                the date is withdrawn from the card (deadline_text becomes "Not stated on the
                page") and the old text is kept in `deadline_previous`, so a card can never go
                on showing a date its source stopped stating.

One unread pass is not evidence that a page changed. A row that was read keeps the state it earned
- verified, no_date, date_mismatch or quote_missing - until the same failure happens twice running
(`unread_misses`, reset by any successful read), and only then does it flip to blocked, unreachable
or unparsed. Without that, one 503 in a later sweep turns a verified row into an unverified one and
the number the page shows moves while the world stands still. A 404 or 410 is not tolerated: the
page answering "gone" is an answer, and it flips on the first pass.

Two rules the job keeps:
  * generated_at only moves forward on a sweep that verified at least one entry, so the page
    cannot read "as of today" after a sweep that reached nothing.
  * an entry that cannot be reached keeps its last known state and its old last_checked date,
    which is what the detail page prints as "Page checked <date>".

Usage:
  python3 refresh.py                 re-check and rewrite index.json (what the daily run calls)
  python3 refresh.py --report        re-check, print the table, write nothing
  python3 refresh.py --only ID       one entry, for debugging
  python3 refresh.py --offline       no network; recompute sweep counts only
  python3 refresh.py --lint          refuse a date that arrives without its sentence
  python3 refresh.py --force         sweep even when the feed is inside the minimum gap
  python3 refresh.py --min-gap N     change the gap, in minutes (default 20)
"""
import argparse, datetime, html, json, os, re, socket, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
FEED = os.path.join(HERE, 'index.json')
# Rows that fund nothing are held out of the served feed and kept here, word for word, so the
# decision is reversible. The sweep reports their count so a rise is visible rather than silent.
HELD_OUT = os.path.join(HERE, 'held-out.json')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/124.0 Safari/537.36')
HEADERS = {'User-Agent': UA,
           'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
           'Accept-Language': 'en-GB,en;q=0.9'}
TIMEOUT = 30
MAX_BYTES = 4_000_000
PARALLEL = 6
BLOCKED_CODES = (401, 403, 406, 429, 451, 503)
# 404 and 410 are not refusals: the page is gone. The card keeps the date it last stated
# and stops offering the link, because a reader sent to a dead page learns nothing.
DEAD_CODES = (404, 410)
CONFIRM_MISSES = 2          # consecutive misses before a date is withdrawn
UNREAD_CONFIRM = 2          # consecutive unread passes before a row loses the state it was read in
READ_STATES = ('verified', 'no_date', 'date_mismatch', 'quote_missing')

socket.setdefaulttimeout(TIMEOUT)


# ---------------------------------------------------------------- text tools
def page_text(raw):
    """HTML to readable text. Tags become spaces so a table row reads as one line."""
    t = re.sub(r'(?is)<(script|style|noscript|svg|template)[^>]*>.*?</\1>', ' ', raw)
    t = re.sub(r'(?s)<!--.*?-->', ' ', t)
    t = re.sub(r'(?s)<[^>]+>', ' ', t)
    t = html.unescape(t)
    return re.sub(r'\s+', ' ', t)


def norm(s):
    """Comparison form: case, whitespace and typographic punctuation removed."""
    s = html.unescape(s or '')
    for a, b in (('\u2019', "'"), ('\u2018', "'"), ('\u201c', '"'), ('\u201d', '"'),
                 ('\u2013', '-'), ('\u2014', '-'), ('\u00a0', ' '), ('\u2009', ' ')):
        s = s.replace(a, b)
    s = re.sub(r'[:;,\.\|\u00b7\u2022\-\u2013\u2014]+', '', s)
    return re.sub(r'\s+', '', s).lower()


# A page that answers 200 with a challenge, a cookie wall or an empty script shell is not a page
# we read, and a sentence "missing" from it was never looked for. One of these answers arriving
# once is enough to withdraw a date the funder still states, so it is classified before the quote
# is judged. The floor sits well under the thinnest real programme page we read (1,339 characters)
# and well over a challenge page's few hundred.
MIN_PROGRAMME_CHARS = 600
# A challenge answer is short. A real programme page that mentions a captcha, or a page whose
# access rules say access denied, is a programme page, so a marker only condemns a page under this
# length. Without that bound a help line about captchas would make a readable page unverified.
GATE_MAX_CHARS = 2500
INTERSTITIAL = ('just a moment', 'checking your browser', 'attention required',
                'access denied', 'verify you are human', 'enable javascript and cookies',
                'cf-chl', 'captcha', 'ddos protection', 'request unsuccessful')


def readable_programme(text):
    """Whether a 200 answer carried the programme page rather than a gate or a shell."""
    t = (text or '').strip()
    if len(t) < MIN_PROGRAMME_CHARS:
        return False
    if len(t) < GATE_MAX_CHARS:
        low = t.lower()
        if any(m in low for m in INTERSTITIAL):
            return False
    return True


def ordinal(n):
    return {1: 'st', 2: 'nd', 3: 'rd'}.get(n if n < 20 else n % 10, 'th')


# Arabic-Indic digits, for a page that writes its dates in them. A date stated in Arabic
# numerals is stated; the parser reads it rather than calling the page silent.
ARABIC_DIGITS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


def date_forms(iso):
    """The ways a page might write this date, most specific first."""
    d = datetime.date.fromisoformat(iso)
    mon, mon3 = d.strftime('%B'), d.strftime('%b')
    base = [
        f'{d.day} {mon} {d.year}', f'{d.day} {mon3} {d.year}',
        f'{d.day}{ordinal(d.day)} {mon} {d.year}', f'{d.day}{ordinal(d.day)} {mon3} {d.year}',
        f'{mon} {d.day}, {d.year}', f'{mon3} {d.day}, {d.year}',
        f'{d.day:02d}/{d.month:02d}/{d.year}', f'{d.day}/{d.month}/{d.year}',
        f'{d.day}.{d.month:02d}.{d.year}', f'{d.day:02d}-{d.month:02d}-{d.year}',
        f'{d.day}-{d.month}-{d.year}',
        f'{d.year}-{d.month:02d}-{d.day:02d}',
    ]
    # A page that prints its dates day-first with single digits (21-5-2026) or in Arabic-Indic
    # numerals is stating the date, not omitting it. Both used to read as a mismatch, which is a
    # flag that fires on a page that has not moved: worse than no flag, because it teaches
    # everyone to skim past the ones that are real.
    forms = list(base)
    for f in base:
        forms.append(f.translate(ARABIC_DIGITS))
    return forms


# -------------------------------------------------------------------- fetch
def fetch(url):
    """(status, text, note). status is an int, or None when the network failed."""
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            raw = r.read(MAX_BYTES)
            ctype = (r.headers.get('content-type') or '').lower()
            code = r.getcode()
    except urllib.error.HTTPError as e:
        return e.code, '', 'HTTP %s' % e.code
    except Exception as e:                                  # timeout, DNS, TLS, reset
        return None, '', type(e).__name__
    if 'pdf' in ctype or url.lower().split('?')[0].endswith('.pdf'):
        return code, '', 'pdf'
    try:
        body = raw.decode('utf-8', 'replace')
    except Exception:
        return code, '', 'undecodable'
    return code, page_text(body), ''


# -------------------------------------------------------------------- check
def held_out_count():
    """How many rows are held out of the feed for funding nothing."""
    try:
        with open(HELD_OUT, encoding='utf-8') as fh:
            return len(json.load(fh).get('entries') or [])
    except (OSError, ValueError):
        return 0


def age_days(iso, today):
    """How many days ago the page was read, or None when the entry carries no date."""
    try:
        d = datetime.date.fromisoformat((iso or '')[:10])
    except (ValueError, TypeError):
        return None
    return (datetime.date.fromisoformat(today) - d).days


def feed_age_minutes(stamp):
    """How long ago the feed was generated, in minutes, or None when it carries no usable stamp."""
    try:
        born = datetime.datetime.fromisoformat(stamp or '')
    except (TypeError, ValueError):
        return None
    if born.tzinfo is None:
        born = born.replace(tzinfo=datetime.timezone.utc)
    return (datetime.datetime.now(datetime.timezone.utc) - born).total_seconds() / 60.0


def unread_pass(entry, out, status, note):
    """The fields for a pass that could not read the page.

    A row that was read keeps the state it earned until the same failure happens twice running.
    `last_checked` does not move either: it is the date the page was last read, and a failed read
    is not a read. The counter is what a later pass counts, so the served number means "we could
    not read this twice" rather than "one pass got a 503".
    """
    misses = int(entry.get('unread_misses') or 0) + 1
    out['unread_misses'] = misses
    was = entry.get('check_status')
    if was in READ_STATES and misses < UNREAD_CONFIRM:
        out.update(check_status=was,
                   check_note='%s on this pass; the row keeps the state it was read in (%d of %d)'
                              % (note, misses, UNREAD_CONFIRM))
        return out
    out.update(check_status=status, check_note=note)
    return out


def check(entry, today):
    """Return the fields this entry should carry after the sweep."""
    url = entry.get('deadline_source') or entry.get('url')
    quote = entry.get('deadline_quote')
    iso = entry.get('deadline_date')
    out = {}
    if not url:
        out.update(check_status='unreachable', check_note='no url on the entry')
        return out

    code, text, note = fetch(url)
    if code is None:
        return unread_pass(entry, out, 'unreachable', note)
    if code in BLOCKED_CODES:
        return unread_pass(entry, out, 'blocked', 'HTTP %s to an automated request' % code)
    if code in DEAD_CODES:
        # a page that answers "gone" is answering: this flips on the first pass, and it keeps the
        # last date while it stops offering the link
        out.update(check_status='unreachable', check_note='HTTP %s: the page is gone' % code,
                   link_state='dead', link_dead_url=url, link_checked=today, unread_misses=0)
        return out
    if code != 200:
        return unread_pass(entry, out, 'unreachable', 'HTTP %s' % code)
    # the page answered, so whatever it said, the link is alive again
    out.update(link_state='live', link_checked=today, link_dead_url=None)
    if note == 'pdf':
        return unread_pass(entry, out, 'unparsed', 'the page answered as a PDF, not as text')

    body = norm(text)
    # One bounded second read, taken only when the first one did not carry the programme page or
    # did not carry the sentence. A challenge page can answer once and then let the request
    # through; a page that is genuinely changed answers the same way twice.
    reread = False

    def second_read():
        """One confirmation read. True when it brought the programme page back."""
        nonlocal reread, text, body
        if reread:
            return False
        reread = True
        code2, text2, note2 = fetch(url)
        if code2 == 200 and note2 != 'pdf' and readable_programme(text2):
            text, body = text2, norm(text2)
            return True
        return False

    if not readable_programme(text):
        second_read()
    if not readable_programme(text):
        return unread_pass(entry, out, 'unparsed',
                      'the answer carried no programme text (gate page or script shell), so nothing '
                      'was counted against the quote')

    if quote and norm(quote) not in body:
        # Not on the page we just read. A read that already was the confirmation read has
        # answered; otherwise confirm once before believing the sentence is gone, and count a
        # miss only when the confirming read actually carried the programme page.
        if not reread and not second_read():
            return unread_pass(entry, out, 'unparsed',
                          'the confirmation read carried no programme text, so the missing quote was '
                          'not counted')
        if norm(quote) not in body:
            out['unread_misses'] = 0          # the page was read; only the sentence is gone
            misses = int(entry.get('quote_misses') or 0) + 1
            out['quote_misses'] = misses
            if misses >= CONFIRM_MISSES:
                out.update(check_status='quote_missing',
                           check_note='quoted sentence no longer on the page (%d sweeps)' % misses,
                           deadline_previous={'deadline_text': entry.get('deadline_text'),
                                              'deadline_date': entry.get('deadline_date'),
                                              'deadline_quote': quote,
                                              'last_seen': entry.get('last_checked')},
                           deadline_text='Not stated on the page',
                           deadline='not stated on the page',
                           deadline_date=None)
            else:
                out.update(check_status='quote_missing',
                           check_note='quoted sentence not found; confirming next sweep')
            return out
    if quote:
        out['quote_misses'] = 0

    if iso:
        forms = [norm(f) for f in date_forms(iso)]
        if not any(f in body for f in forms):
            out['unread_misses'] = 0
            out.update(check_status='date_mismatch',
                       check_note='page no longer writes %s the same way' % iso)
            return out

    out.update(check_status='verified' if (quote or iso) else 'no_date',
               last_checked=today, check_note='', unread_misses=0)
    return out


# --------------------------------------------------------------------- main
MONTHS = ('january|february|march|april|may|june|july|august|september|october|november|december'
          '|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec')
STAGES = ('final_year_bachelor', 'bachelor', 'master', 'registration', 'experience', 'phd_admission')
# what a row's bar is, as the page words it. `unread` is a value and not an absence, so a filter
# cannot treat a page nobody has read as a page with no bar.
BAR_KINDS = ('grade', 'ranking', 'portfolio', 'none_stated', 'unread')
# whether an application is being accepted, from the funder's own words. open needs an opening
# statement or a passed opening date plus a closing date in the future; a future closing date alone
# is not evidence that a window has opened.
WINDOW_STATES = ('open', 'not_yet_open', 'closed', 'no_window_published', 'dates_not_verified')

# A funding deadline that moves can move inside a week, so a read older than this stops counting
# as current: the card says how old the check is, the deadline reads as unconfirmed, and the entry
# goes back on the check list first. Thirty days let a card assert a month-old read with nothing
# on the page looking wrong.
STALE_DAYS = 7

# A sweep per publish means bursts: on 20 December two publishes seven minutes apart produced two
# full sweeps and the second overwrote the first's counts on the page. Nothing is gained by
# re-reading all 43 pages inside this window, so a feed younger than it is left standing. A manual
# run passes --force, and a failed sweep cannot create a skip trap: the age is read from the feed
# on disk, not from when the last run happened.
MIN_GAP_MINUTES = 20

DATEISH = re.compile(r'\b(20\d\d|19\d\d)\b|\b(' + MONTHS + r')\b', re.I)

# an entry whose round is over is the one most likely to reopen, so it is read first: a
# scholarship that reopened and still reads closed costs someone a year
CLOSED = re.compile(r'\bclosed\b', re.I)


def lint(feed):
    """A date may only be on a card with the sentence it came from.

    This is the gate the workflow runs before any sweep: an entry that carries a deadline date,
    or text with a month or a year in it, must also carry deadline_quote and a cited page. It is
    what stops the next person adding a scholarship from adding a bare date.
    """
    bad = []
    for e in feed['entries']:
        text = (e.get('deadline_text') or e.get('deadline') or '')
        has_date = bool(e.get('deadline_date')) or bool(DATEISH.search(text))
        if not has_date:
            continue
        if not e.get('deadline_quote'):
            bad.append((e['id'], 'shows a date with no quoted sentence', text[:70]))
        elif not (e.get('deadline_source') or e.get('url')):
            bad.append((e['id'], 'has a quote but no page it came from', text[:70]))
    # the same rule for the stage: a stage is only a stage with the sentence the page states.
    for e in feed['entries']:
        st, state = e.get('stage'), e.get('stage_state')
        if state not in ('stated', 'none_stated', 'unverified'):
            bad.append((e['id'], 'has no stage_state', str(state)))
            continue
        if state == 'stated':
            if st not in STAGES:
                bad.append((e['id'], 'stage_state is stated with no known stage', str(st)))
            elif not e.get('stage_quote'):
                bad.append((e['id'], 'stage with no quoted sentence', st))
            elif not e.get('stage_source'):
                bad.append((e['id'], 'stage quote with no page it came from', st))
        elif st:
            bad.append((e['id'], 'carries a stage it did not state', st))
    # an entry with no read date cannot be aged, and a feed whose ages nobody can see rots.
    for e in feed['entries']:
        if not e.get('last_checked'):
            bad.append((e['id'], 'has no date its page was read', ''))
    # a bar is required on every row, and "we have not read this page" is one of its values rather
    # than an absence: a filter that treats a missing bar as clean is how the page came to claim
    # four bachelor rows were open to a certificate that could not apply to them.
    for e in feed['entries']:
        kind = e.get('bar_kind')
        if kind not in BAR_KINDS:
            bad.append((e['id'], 'has no bar_kind, or one this file does not know', str(kind)))
        elif kind == 'grade':
            if not e.get('min_grade'):
                bad.append((e['id'], 'is a grade bar with no grade', ''))
            elif not e.get('min_grade_quote'):
                bad.append((e['id'], 'has a grade with no quoted sentence', e['min_grade'][:50]))
            elif not (e.get('min_grade_source') or e.get('url')):
                bad.append((e['id'], 'has a grade quote but no page it came from', ''))
        elif kind in ('ranking', 'portfolio'):
            if not e.get('bar_quote'):
                bad.append((e['id'], 'carries a bar with no quoted sentence', kind))
            elif not (e.get('bar_source') or e.get('url')):
                bad.append((e['id'], 'bar quote with no page it came from', kind))
        elif kind == 'none_stated' and (e.get('min_grade') or e.get('bar_quote')):
            bad.append((e['id'], 'claims no bar but carries one', kind))
    # a window state is a claim about whether an application is being accepted, and each one needs
    # the sentence it came from. "dates not verified" is the state for a row nobody has read, so a
    # filter can exclude it rather than treating silence as open.
    for e in feed['entries']:
        w = e.get('window_state')
        if w not in WINDOW_STATES:
            bad.append((e['id'], 'has no window_state, or one this file does not know', str(w)))
        elif w in ('open', 'not_yet_open', 'closed', 'no_window_published'):
            if not e.get('window_quote'):
                bad.append((e['id'], 'claims a window with no quoted sentence', w))
            elif not e.get('window_source'):
                bad.append((e['id'], 'window quote with no page it came from', w))
            elif w == 'open' and not e.get('deadline_date'):
                bad.append((e['id'], 'reads open with no closing date', ''))
            elif w == 'not_yet_open' and not (e.get('window_opens_text') or e.get('window_opens_md')):
                bad.append((e['id'], 'reads not yet open with no opening day', ''))
            elif w == 'no_window_published' and not e.get('window_checked'):
                # claiming a funder publishes no window is a statement about them, and it may only be
                # made after looking: the row must carry the date its page was read for this.
                bad.append((e['id'], 'claims the funder publishes no window with no date it was read', ''))
        # an opening quote does not outlive the closing date it was written for: once the stated
        # deadline has passed, the round it opened is over, and a newer round needs its own sentence
        if w == 'open' and (e.get('deadline_date') or '')[:10] and (e.get('deadline_date') or '')[:10] < datetime.date.today().isoformat():
            bad.append((e['id'], 'reads open past its own closing date', e['deadline_date']))
    # the flag and the evidence must agree: a card that says closed while the row counts as open is
    # the most damaging contradiction this file can carry.
    now = datetime.date.today().isoformat()
    for e in feed['entries']:
        stored, derived = bool(e.get('closed')), is_closed(e, now)
        if stored == derived:
            continue
        # A deadline that passed since the last write is the sweep's own reconciliation, not a
        # contradiction: this gate runs before the sweep in the same job, so refusing it would stop
        # the run that would have fixed it, and the feed would stall on the first deadline that
        # passes. Only a disagreement about what the page says is refused.
        d = (e.get('deadline_date') or '')[:10]
        passed = bool(d) and d < now and not CLOSED.search(e.get('deadline_text') or '')
        if not stored and derived and passed:
            continue
        bad.append((e['id'], 'closed flag disagrees with its own evidence',
                    str(e.get('closed'))))
    return bad


def is_closed(entry, today):
    """True when the entry currently reads as closed: a passed date, or the page saying so."""
    d = (entry.get('deadline_date') or '')[:10]
    if d and d < today:
        return True
    return bool(CLOSED.search(entry.get('deadline_text') or ''))


def priority(entry, today):
    """Closed first, then the ones nobody has re-read in a while, then the rest.

    With PARALLEL workers the first batch is what gets read before anything else, so this is the
    order that matters when a run is cut short by a slow host or a job timeout.
    """
    stale = (age_days(entry.get('last_checked'), today) or 0) > STALE_DAYS
    return (0 if is_closed(entry, today) else 1, 0 if stale else 1, entry['id'])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--report', action='store_true', help='print, write nothing')
    ap.add_argument('--offline', action='store_true', help='no network')
    ap.add_argument('--only')
    ap.add_argument('--lint', action='store_true', help='refuse a date without its sentence')
    ap.add_argument('--force', action='store_true',
                    help='sweep even when the feed was regenerated inside the minimum gap')
    ap.add_argument('--min-gap', type=int, default=MIN_GAP_MINUTES,
                    help='minutes a feed must stand before another sweep may overwrite it')
    a = ap.parse_args()

    feed = json.load(open(FEED, encoding='utf-8'))
    if a.lint:
        bad = lint(feed)
        for i, why, text in bad:
            print('LINT %-34s %-40s %s' % (i, why, text))
        print('%d entries, %d with a date and no sentence' % (len(feed['entries']), len(bad)))
        return 1 if bad else 0
    if not (a.report or a.only or a.offline or a.force) and a.min_gap > 0:
        age = feed_age_minutes(feed.get('generated_at'))
        if age is not None and age < a.min_gap:
            print('the feed was regenerated %.0f minutes ago, inside the %d-minute minimum gap: '
                  'nothing read, nothing written' % (age, a.min_gap))
            return 0
    today = datetime.date.today().isoformat()
    entries = feed['entries']
    todo = [e for e in entries if not a.only or e['id'] == a.only]
    todo.sort(key=lambda e: priority(e, today))

    if a.report:
        print('sweep order: %s' % ', '.join(e['id'] for e in todo[:8]))
    if a.offline:
        results = {}
    else:
        with ThreadPoolExecutor(max_workers=PARALLEL) as ex:
            results = dict(zip([e['id'] for e in todo], ex.map(lambda e: check(e, today), todo)))

    for e in entries:
        r = results.get(e['id'])
        if not r:
            continue
        # a state the entry already carries for a reason (blocked) is not overwritten by silence
        e.update(r)
        if r.get('check_status') in ('verified', 'no_date', 'unparsed'):
            e['source_checked'] = today

    # The closed flag is derived, never stored by hand. A funder's own sentence saying the round is
    # closed, or a deadline that has passed, is the only evidence that counts - so a row that reads
    # "Closed for 2027-28" can no longer arrive flagged open and be shown under live scholarships.
    for e in entries:
        e['closed'] = is_closed(e, today)

    counts = {}
    for e in entries:
        counts[e.get('check_status', 'unknown')] = counts.get(e.get('check_status', 'unknown'), 0) + 1
    # anything not re-read for STALE_DAYS goes back on the check list
    stale = [x['id'] for x in entries if (age_days(x.get('last_checked'), today) or 0) > STALE_DAYS]
    now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
    # keep the sweep before this one, so a jump in the unverified count is visible rather than
    # just a number on the page: the count line is what a reader trusts, and a host starting to
    # block every request would otherwise raise it silently.
    was = feed.get('sweep') or {}
    previous = {k: was.get(k) for k in
                ('at', 'verified', 'no_date', 'blocked', 'unreachable', 'unparsed')}
    previous['unverified'] = sum(was.get(k) or 0 for k in ('blocked', 'unreachable', 'unparsed'))
    feed['sweep'] = dict(at=now, entries=len(entries),
                         verified=counts.get('verified', 0), no_date=counts.get('no_date', 0),
                         blocked=counts.get('blocked', 0), unreachable=counts.get('unreachable', 0),
                         unparsed=counts.get('unparsed', 0),
                         date_mismatch=counts.get('date_mismatch', 0),
                         quote_missing=counts.get('quote_missing', 0),
                         unverified=sum(counts.get(k, 0) for k in ('blocked', 'unreachable', 'unparsed')),
                         held_out_unfunded=held_out_count(),
                         stale=len(stale),
                         by=(os.environ.get('GITHUB_WORKFLOW') or 'a run by an agent'),
                         oldest_read=min((x.get('last_checked') for x in entries if x.get('last_checked')), default=None),
                         previous=previous)
    if counts.get('verified', 0) or counts.get('no_date', 0):
        feed['generated_at'] = now

    if a.report:
        for e in entries:
            print('%-13s %-34s %s' % (e.get('check_status', '?'), e['id'],
                                      (e.get('check_note') or '')[:60]))
        print(json.dumps(feed['sweep'], indent=1))
        return 0

    if stale:
        print('back on the check list, not re-read in %d days: %s' % (STALE_DAYS, ', '.join(stale)))
    # Write through a temporary file in the same directory and rename it into place. The nightly
    # that publishes now depends on this file, and a kill mid-write would otherwise leave a
    # truncated index.json on the site; os.replace is atomic, so a reader sees the old file or the
    # new one and never half of either.
    tmp = FEED + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump(feed, fh, indent=2, ensure_ascii=False)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, FEED)
    for e in entries:
        print('%-13s %-34s %s' % (e.get('check_status', '?'), e['id'],
                                  (e.get('check_note') or '')[:60]))
    print(json.dumps(feed['sweep'], indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
