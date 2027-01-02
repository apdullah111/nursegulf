#!/usr/bin/env python3
"""NurseGulf link health: every course, event, job and scholarship link, checked.

The rule from the owner (2026-12-08): a record whose link, opened, gives an error, has
moved off its own page, or has closed, comes off the site. Only working records stay.

Two things this file is built to never do:

  * Remove a record because the *checker* failed. A checker error, a rate-limit block, a
    WAF answering 403, a JS-rendered page with no title in the HTML: all of those are
    UNKNOWN, and UNKNOWN never touches a strike. The distinction is the Verdict type
    below, not a comment in a branch.
  * Remove a record on one bad reading. A DEAD verdict is a strike; two consecutive
    strikes remove the record. One timeout, one 500 at 3am, keeps a good course.

Every removal keeps its whole record, the reason, the HTTP status and the date in
linkhealth/removed.json, and appends a line to linkhealth/removals.jsonl, so a provider
that comes back can be restored without a re-crawl.

Run:
  python3 linkhealth/check.py --feed all --budget 1200
  python3 linkhealth/check.py --feed courses --dry-run
  python3 linkhealth/check.py --report
  python3 linkhealth/check.py --restore courses:some-course-id
  python3 linkhealth/check.py --recheck-removed
"""
import argparse
import datetime
import json
import os
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
# The data directory and the checkout can be pointed elsewhere so the suite runs against
# fixture feeds instead of the live ones.
DATA = os.environ.get('LINKHEALTH_HOME') or HERE
REPO = os.environ.get('LINKHEALTH_REPO') or os.path.dirname(HERE)
STATE_PATH = os.path.join(DATA, 'state.json')
REMOVED_PATH = os.path.join(DATA, 'removed.json')
FLAGS_PATH = os.path.join(DATA, 'flagged.json')
LOG_PATH = os.path.join(DATA, 'removals.jsonl')
REPORT_PATH = os.path.join(DATA, 'report.json')

FEEDS = ('courses', 'events', 'scholarships', 'jobs')
def feed_path(feed):
    return os.path.join(REPO, feed, 'index.json')


FEED_LISTS = {'courses': 'courses', 'events': 'events', 'scholarships': 'entries'}
FEED_TITLE = {'courses': 'title', 'events': 'title', 'scholarships': 'name', 'jobs': 'title'}

# --- politeness -------------------------------------------------------------------
# Rate limits matter more than speed. One request at a time per host, spaced out, and a
# small global cap. A checker that gets the site's IP blocked is worse than no checker.
UA = os.environ.get(
    'LINKHEALTH_UA',
    'NurseGulfLinkHealth/1.0 (+https://apdullah111.github.io/nursegulf/; link check for a '
    'nursing course/job directory; contact: apdullah111 on GitHub)')
HOST_SPACING = float(os.environ.get('LINKHEALTH_HOST_SPACING', '0.5'))
WORKERS = int(os.environ.get('LINKHEALTH_WORKERS', '6'))
TIMEOUT = float(os.environ.get('LINKHEALTH_TIMEOUT', '25'))
RETRIES_429 = int(os.environ.get('LINKHEALTH_429_RETRIES', '2'))
ROBOTS = os.environ.get('LINKHEALTH_ROBOTS', '1') not in ('0', 'false', 'no')
STRIKES_TO_REMOVE = 2
MAX_BODY = 400_000

# Hosts that answer 403/404 to a script while the posting is live (RUNBOOK 2026-12-08:
# LAU Medical Center answered 404 to HEAD and 200 to GET; lifepoint/chs sit behind a WAF).
# On these, a status code is not a reading, so it can never produce a DEAD verdict.
WAF_HOSTS = {'jobs.lifepointhealth.net', 'jobs.chs.net'}
# Hosts whose page is a JavaScript shell with nothing in the HTML to judge. Their proof of
# life comes from the source's own API (see ADAPTERS), not from the rendered page.
# whoacademy.org answers every /learning/course-v1:... URL with the same app shell and a
# generic og:title, and its Open edX API path serves that same shell for a real course and a
# made-up one alike, so there is no instrument here that can tell a live course from a
# delisted one. Those rows read UNKNOWN and stay: a blind spot is reported, never guessed at.
SPA_HOSTS = {'www.mycareersfuture.gov.sg', 'whoacademy.org'}

ALIVE, DEAD, FLAG, UNKNOWN, UNVERIFIABLE = 'alive', 'dead', 'flag', 'unknown', 'unverifiable'

# UNVERIFIABLE is not UNKNOWN. UNKNOWN says this reading got nowhere and the next pass should try
# again. UNVERIFIABLE says this host answers every URL with an app shell and nothing in the checker
# can read it, so trying again tomorrow costs the same and learns the same nothing. Rows on such a
# host are set aside by name and counted on their own line, never inside "unknown", where a third
# of the feed would read like work in progress (owner, 2026-12-30). They are re-tried every
# UNVERIFIABLE_RETEST_DAYS in case the host changes. A host belongs here only after a record
# adapter has been looked for and does not cover it: on 2026-12-30 the Oracle Cloud boards were on
# this list for an afternoon and came off it the same day, because their own requisition list does
# answer the liveness question (see ORACLE_CE_URL below).
UNVERIFIABLE_HOSTS = set()
UNVERIFIABLE_RETEST_DAYS = 14

# Hard failures. Only these count as a strike against a record.
# A 404 or 410 is the site saying the page is gone. A 5xx is the site failing to answer, which is
# not evidence that a vacancy closed - on 15 December 500, 501 and 505 were counted as hard dead, so
# a bad minute at a board could remove a live posting. They are ambiguous now and keep the record.
HARD_STATUS = {404: 'http_404', 410: 'http_410'}
# Blocked or throttled: the site is refusing the checker, not saying the page is gone.
SOFT_STATUS = {401: 'auth_required', 403: 'blocked_403', 405: 'method_not_allowed',
               406: 'not_acceptable_406', 429: 'throttled_429', 451: 'legal_block'}

# A 5xx is the site failing to answer, not the site saying the page is gone - but it is also not a
# page a nurse can use, and filing it as UNKNOWN meant such a row could never leave the feed at all
# (found 2026-12-21: the reason names were renamed to upstream_5xx on 15 December and the branch that
# consumes them was never brought along, so 500/501/502 fell through to the blocked-status path).
# The 15 December protection is kept where it belongs: a 5xx is one strike, two separate readings
# remove, and UNSTABLE_REASONS makes the removal read the page a third time first, so a bad minute at
# a board cannot delete a live posting.
UPSTREAM_STATUS = {500: 'upstream_500', 501: 'upstream_501', 502: 'upstream_502',
                   503: 'upstream_503', 504: 'upstream_504', 505: 'upstream_505'}

# A page that says, in its own words, that the thing is gone. Matched against visible text
# near the top of the page only: a full-page substring search hits "expired" in a footer
# script and would delete live records.
GONE_PHRASES = [
    'course no longer available', 'no longer available', 'this course has been removed',
    'course has ended', 'course closed', 'no longer offered', 'no longer accepting',
    'not currently accepting', 'position filled', 'position has been filled',
    'vacancy has been filled', 'no longer accepting applications', 'applications closed',
    'applications are closed', 'registration closed', 'registration is closed',
    'registration has closed', 'registrations have closed', 'this event has ended',
    'event has ended', 'event has taken place', 'this job has expired', 'job has expired',
    'this vacancy has expired', 'vacancy closed', 'this job is no longer',
    'this posting is no longer', 'posting has closed', 'requisition is closed',
    'no longer posted', 'this page is no longer', 'opportunity has closed',
    'scholarship closed', 'applications for this scholarship have closed',
]
# A redirect that lands on one of these paths has left the record for a front door or an
# index: a course URL 301ing to the provider's homepage is a dead record, not a move.
INDEX_PATHS = {'', '/', '/index.html', '/index.htm', '/home', '/en', '/en/', '/index.php',
               '/search', '/jobs', '/job', '/careers', '/careers/', '/vacancies',
               '/courses', '/courses/', '/course', '/course/', '/events', '/events/',
               '/event', '/event/', '/scholarships', '/scholarships/', '/training',
               '/training/', '/catalog', '/catalogue', '/browse', '/list', '/listing',
               '/opportunities', '/all-jobs', '/job-search', '/past-events'}

_stop = {'the', 'and', 'for', 'with', 'from', 'your', 'you', 'our', 'this', 'that', 'a',
         'an', 'of', 'in', 'on', 'to', 'at', 'by', 'or', 'is', 'are', 'be', 'as', 'its',
         'their', 'his', 'her', 'it', 'we', 'us', 'will', 'can', 'all', 'new'}


# --- verdict ----------------------------------------------------------------------
class Verdict:
    """The only place a reading becomes a decision.

    kind is ALIVE, DEAD, FLAG or UNKNOWN. UNKNOWN carries a reason that names what got in
    the checker's way, and the sweep never lets an UNKNOWN change a record's strikes.
    """

    __slots__ = ('kind', 'reason', 'status', 'final_url', 'detail', 'phrase')

    def __init__(self, kind, reason='', status=None, final_url=None, detail='', phrase=''):
        self.kind, self.reason, self.status = kind, reason, status
        self.final_url, self.detail, self.phrase = final_url, detail, phrase

    def as_dict(self):
        return {'kind': self.kind, 'reason': self.reason, 'status': self.status,
                'final_url': self.final_url, 'detail': self.detail, 'phrase': self.phrase}

    def __repr__(self):
        return f'Verdict({self.kind},{self.reason},{self.status})'


def checker_error(exc, status=None, detail=''):
    """An exception inside the checker itself. Never a dead link."""
    return Verdict(UNKNOWN, 'checker_error', status, detail=f'{type(exc).__name__}: {exc}')


# --- storage ----------------------------------------------------------------------
_lock = threading.Lock()


def load_json(path, default):
    try:
        with open(path, encoding='utf8') as f:
            return json.load(f)
    except FileNotFoundError:
        return default
    except Exception:
        # A corrupt state file is a checker failure, not an empty history: keep it, and
        # let the run fail loudly rather than treating every record as never checked.
        raise SystemExit(f'{path} is unreadable; fix or move it before running')


def save_json(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write('\n')
    os.replace(tmp, path)


def state():
    return load_json(STATE_PATH, {'version': 1, 'records': {}})


def removed():
    return load_json(REMOVED_PATH, {})


def flags():
    return load_json(FLAGS_PATH, {})


# --- fetching ---------------------------------------------------------------------
class _Chain(urllib.request.HTTPRedirectHandler):
    """Follows redirects but remembers every hop, so the landed URL can be compared."""

    def __init__(self):
        self.hops = []

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.hops.append((code, newurl))
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Response:
    __slots__ = ('status', 'final_url', 'body', 'hops', 'error', 'error_kind')

    def __init__(self):
        self.status = None
        self.final_url = None
        self.body = ''
        self.hops = []
        self.error = None
        self.error_kind = None


class HostGate:
    """One request at a time per host, spaced by HOST_SPACING, with 429 backoff.

    The per-host limit is the one that matters: a global cap of six workers still puts one
    request at a time into any single site.
    """

    def __init__(self, spacing=HOST_SPACING):
        self.spacing = spacing
        self.next_at = {}
        self.lock = threading.Lock()

    def wait(self, host):
        while True:
            with self.lock:
                now = time.time()
                ready = self.next_at.get(host, 0.0)
                if now >= ready:
                    self.next_at[host] = now + self.spacing
                    return
                delay = min(ready - now, self.spacing)
            time.sleep(delay)

    def penalise(self, host, seconds):
        with self.lock:
            self.next_at[host] = max(self.next_at.get(host, 0.0), time.time() + seconds)


GATE = HostGate()

# Hosts that answered 429 during this run. A throttled host is not read again in the same
# run: retrying it burns the budget (two retries with 5s and 10s sleeps per URL) and teaches
# us nothing new, while the rows we did not read keep their state for a later pass.
THROTTLED = set()
THROTTLED_LOCK = threading.Lock()


def host_throttled(host):
    with THROTTLED_LOCK:
        return host in THROTTLED


def mark_throttled(host):
    with THROTTLED_LOCK:
        THROTTLED.add(host)


COOLDOWN_MINUTES = 20


def cooldown_path():
    """Where the cool-down list lives. A function, not a constant, so it follows REPO - the tests
    point REPO at a scratch tree and a constant captured at import would write into the real repo."""
    return os.path.join(REPO, 'linkhealth', 'throttle.json')
_cooldown_lock = threading.Lock()


def _cooldowns():
    return load_json(cooldown_path(), {}) or {}


def cooldown_active(host):
    """Is this host still cooling down after a 429? A host that tells us to stop gets twenty
    quiet minutes, not a retry in the next window: hitting a throttling board harder is how a
    board becomes a permanent block (owner, 2026-01-02)."""
    until = _cooldowns().get((host or '').lower())
    if not until:
        return False
    return until > datetime.datetime.now(datetime.timezone.utc).isoformat()


def set_cooldown(host, minutes=COOLDOWN_MINUTES):
    host = (host or '').lower()
    if not host:
        return
    try:
        with _cooldown_lock:
            cd = _cooldowns()
            until = (datetime.datetime.now(datetime.timezone.utc)
                     + datetime.timedelta(minutes=minutes)).replace(microsecond=0).isoformat()
            cd[host] = until
            # Drop expired entries so the file stays a short list of hosts actually cooling.
            now = datetime.datetime.now(datetime.timezone.utc).isoformat()
            cd = {k: v for k, v in cd.items() if v > now}
            os.makedirs(os.path.dirname(cooldown_path()), exist_ok=True)
            save_json(cooldown_path(), cd)
    except Exception:
        # The cool-down is a courtesy to the host, not a reading: if it cannot be written, the
        # 429 still stands and nothing about the record changes.
        pass


def reset_throttles():
    """Forget which hosts parked us. Parking is a decision about one pass: the rest of that
    host's records wait for a LATER pass, and a later pass is a later sweep. THROTTLED is
    module-level, so without a reset one 429 parks the host for every later sweep in the same
    process and for every direct check_record caller after it."""
    with THROTTLED_LOCK:
        THROTTLED.clear()
_robots_cache = {}
_robots_lock = threading.Lock()


def host_of(url):
    try:
        return urllib.parse.urlparse(url).netloc.lower()
    except Exception:
        return ''


def robots_allows(url):
    """A cached robots.txt check. A site that asks not to be crawled is not a dead link:
    its record is left UNKNOWN and untouched."""
    if not ROBOTS:
        return True
    host = host_of(url)
    if not host:
        return True
    scheme = urllib.parse.urlparse(url).scheme or 'https'
    with _robots_lock:
        cached = _robots_cache.get(host)
    if cached is None:
        rules = []
        try:
            GATE.wait(host)
            req = urllib.request.Request(f'{scheme}://{host}/robots.txt',
                                         headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=10) as r:
                body = r.read(200_000).decode('utf-8', 'replace')
            agent_ok = False
            for line in body.splitlines():
                line = line.split('#', 1)[0].strip()
                if not line or ':' not in line:
                    continue
                k, v = line.split(':', 1)
                k, v = k.strip().lower(), v.strip()
                if k == 'user-agent':
                    agent_ok = (v == '*' or 'nursegulf' in v.lower())
                elif k == 'disallow' and agent_ok and v:
                    rules.append(v)
        except Exception:
            rules = []  # no robots.txt, or unreadable: nothing to honour
        with _robots_lock:
            _robots_cache[host] = rules
        cached = rules
    path = urllib.parse.urlparse(url).path or '/'
    for rule in cached:
        if rule == '/':
            return False
        if path.startswith(rule.rstrip('*')):
            return False
    return True


def fetch(url, method='GET'):
    """One polite request. Never raises: a failure comes back as a Response with error set,
    so the caller can tell a dead page from a broken checker."""
    res = Response()
    if not re.match(r'^https?://', url or ''):
        res.error, res.error_kind = 'not an absolute http(s) url', 'bad_url'
        return res
    host = host_of(url)
    if host_throttled(host):
        res.status = 429
        res.error_kind = 'throttled_429'
        return res
    if cooldown_active(host):
        res.status = 429
        res.error_kind = 'throttled_cooldown'
        return res
    for attempt in range(RETRIES_429 + 1):
        chain = _Chain()
        opener = urllib.request.build_opener(chain)
        req = urllib.request.Request(url, method=method, headers={
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-GB,en;q=0.9',
        })
        try:
            GATE.wait(host)
            with opener.open(req, timeout=TIMEOUT) as r:
                res.status = r.status
                res.final_url = r.geturl()
                res.hops = list(chain.hops)
                res.body = r.read(MAX_BODY).decode('utf-8', 'replace')
                return res
        except urllib.error.HTTPError as e:
            res.status = e.code
            res.final_url = getattr(e, 'url', url)
            res.hops = list(chain.hops)
            try:
                res.body = e.read(MAX_BODY).decode('utf-8', 'replace')
            except Exception:
                res.body = ''
            if e.code == 429:
                # One 429 is the host telling us to stop. Park it and keep the reading:
                # the rest of its records wait for a later pass, unread, not marked dead.
                mark_throttled(host)
                set_cooldown(host)
                return res
            if e.code in (502, 503, 504) and attempt < RETRIES_429:
                GATE.penalise(host, 4.0 * (attempt + 1))
                continue
            return res
        except urllib.error.URLError as e:
            reason = getattr(e, 'reason', e)
            res.error = str(reason)
            res.error_kind = _net_kind(reason)
            return res
        except (socket.timeout, TimeoutError):
            res.error, res.error_kind = 'timed out', 'timeout'
            return res
        except Exception as e:  # anything else is the checker, not the link
            res.error, res.error_kind = f'{type(e).__name__}: {e}', 'checker_error'
            return res
    return res


def _net_kind(reason):
    text = str(reason).lower()
    if isinstance(reason, socket.gaierror) or 'name or service not known' in text \
            or 'nodename nor servname' in text or 'temporary failure in name resolution' in text:
        return 'dns_failure'
    if 'connection refused' in text:
        return 'connection_refused'
    if 'timed out' in text or 'timeout' in text:
        return 'timeout'
    if 'certificate' in text or 'ssl' in text or 'tls' in text:
        return 'tls_error'
    if 'no route to host' in text or 'network is unreachable' in text:
        return 'unreachable'
    if 'reset by peer' in text or 'connection aborted' in text or 'broken pipe' in text:
        return 'connection_reset'
    return 'network_error'


# Network failures that say the host is not serving this URL at all: a strike.
NET_HARD = {'dns_failure', 'connection_refused', 'timeout', 'tls_error', 'unreachable',
            'connection_reset', 'network_error'}
# Failures that can also mean our own egress cannot reach the host at all. A whole host
# being unreachable from the checker's network is a fact about the checker, not about the
# record: the site root is probed once, and if it fails the same way the record is UNKNOWN.
NET_AMBIGUOUS = {'timeout', 'unreachable', 'network_error', 'connection_reset'}
# A timeout or a 5xx is the one place the safety property does not hold: a server error on
# two separate readings removes a record, because a page that answers with a server error is
# not a page a nurse can use. It is bounded by an extra confirmation read at the moment of
# removal, so a transient blip at a healthy host cannot line up twice by coincidence, and by
# an archive entry that carries the status class and every reading behind the removal
# (owner, 2026-12-08).
UNSTABLE_REASONS = {'timeout', 'unreachable', 'network_error', 'connection_reset',
                    'dns_failure', 'connection_refused', 'tls_error',
                    'http_500', 'http_501', 'http_505',
                    'upstream_500', 'upstream_501', 'upstream_502',
                    'upstream_503', 'upstream_504', 'upstream_505'}

# A row no page will confirm for a fortnight is more likely gone than blocked, but a host that
# refuses an automated read has told us nothing, so refusal alone must never delete a posting
# (owner, 2026-12-21). The rule is narrow on purpose: it needs fourteen consecutive days of
# UNKNOWN *and* no second, independent, readable posting for the same employer and role. Anything
# that can be corroborated stays however long the original host refuses us, and a plain 404/410
# still goes on the second reading through the DEAD path above.
UNREADABLE_DAYS = 14
UNREADABLE_REASON = 'unreadable_and_uncorroborated'


def _norm(s):
    return ' '.join((s or '').lower().split())


def _pair(r):
    """(employer, title) for a record. collect() keeps employer inside raw, not on the record."""
    raw = r.get('raw') or {}
    return (_norm(r.get('employer') or raw.get('employer')), _norm(r.get('title') or raw.get('title')))


def _corroborating_keys(recs, st, since):
    """(employer, title) pairs that some other record answers for, read as ALIVE inside the window."""
    idx = {}
    for r in recs:
        if (st['records'].get(key_of(r)) or {}).get('verdict') != ALIVE:
            continue
        if (st['records'].get(key_of(r)) or {}).get('last_check', '') < since:
            continue
        pair = _pair(r)
        if pair[0] and pair[1]:
            idx.setdefault(pair, set()).add(key_of(r))
    return idx


def age_out_unreadable(st, rm, recs, summary, started, today, dry_run=False):
    """Remove records unreadable for UNREADABLE_DAYS with no corroboration (owner, 2026-12-21).

    Records that can be corroborated keep an entry saying which record corroborates them, so
    "kept because another source confirms it is open" is visible rather than inferred.
    """
    idx = _corroborating_keys(recs, st, today)
    for r in recs:
        k = key_of(r)
        e = st['records'].get(k) or {}
        since = e.get('unknown_since')
        if not since or e.get('verdict') != UNKNOWN:
            continue
        try:
            days = (datetime.date.fromisoformat(today) - datetime.date.fromisoformat(since)).days
        except Exception:
            continue
        if days < UNREADABLE_DAYS:
            continue
        pair = _pair(r)
        others = {x for x in idx.get(pair, set()) if x != k}
        if others:
            e['corroborated_by'] = sorted(others)[0]
            e['corroborated_at'] = today
            st['records'][k] = e
            continue
        entry = {'feed': r['feed'], 'id': r['id'], 'title': r['title'], 'url': r['url'],
                 'failure_type': UNREADABLE_REASON, 'status_class': 'unreadable',
                 'readings': list(e.get('readings') or []), 'http_status': e.get('status'),
                 'final_url': e.get('final_url'), 'detail': f'unreadable {days} days, no corroboration',
                 'strikes': e.get('strikes'), 'removed_at': today, 'unknown_since': since,
                 'record': r['raw']}
        summary['removed'] += 1
        summary['by_feed'][r['feed']]['removed'] += 1
        summary['removals'].append({'key': k, 'feed': r['feed'], 'id': r['id'],
                                    'title': r['title'], 'url': r['url'],
                                    'failure_type': UNREADABLE_REASON,
                                    'http_status': e.get('status'),
                                    'final_url': e.get('final_url'),
                                    'detail': entry['detail']})
        if dry_run:
            continue
        rm[k] = entry
        log_line({'event': 'removed', 'at': started.isoformat(), **{
            x: entry[x] for x in ('feed', 'id', 'title', 'url', 'failure_type',
                                  'http_status', 'final_url', 'detail', 'strikes')}})
        st['records'].pop(k, None)
        if r['feed'] == 'jobs':
            prune_jobs_files([k])
        else:
            prune_static_feed(r['feed'], [k])
    return summary


def status_class(reason):
    """What kind of failure removed the record, for the archive."""
    if reason.startswith('http_5') or reason.startswith('upstream_5'):
        return 'server_error_5xx'
    if reason in ('timeout', 'unreachable', 'network_error', 'connection_reset'):
        return 'network_timeout'
    if reason in ('dns_failure', 'connection_refused', 'tls_error'):
        return 'network_unreachable'
    return 'http_status'

_root_probe = {}
_root_lock = threading.Lock()


def host_root_fails(url):
    host = host_of(url)
    with _root_lock:
        if host in _root_probe:
            return _root_probe[host]
    scheme = urllib.parse.urlparse(url).scheme or 'https'
    res = fetch(f'{scheme}://{host}/')
    failed = bool(res.error) or (res.status is not None and res.status >= 500)
    with _root_lock:
        _root_probe[host] = failed
    return failed


# --- reading the page -------------------------------------------------------------
def visible_text(body):
    body = re.sub(r'(?is)<(script|style|noscript|template|svg)[^>]*>.*?</\1>', ' ', body)
    body = re.sub(r'(?is)<!--.*?-->', ' ', body)
    body = re.sub(r'(?s)<[^>]+>', ' ', body)
    body = (body.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&#39;', "'")
            .replace('&quot;', '"').replace('&lt;', '<').replace('&gt;', '>'))
    return re.sub(r'\s+', ' ', body).strip()


def norm(s):
    return re.sub(r'[^a-z0-9]+', ' ', (s or '').lower()).strip()


def title_match(want, page_title, text):
    """Does the page still describe this record?

    Exact normalized containment first, then token coverage, because job titles carry
    location and shift suffixes on the page ("Registered Nurse (RN) Rehabilitation - PRN in
    Oak Creek, WI") and abbreviations in the feed ("RN Rehab").
    """
    w = norm(want)
    if not w or len(w) < 4:
        return True  # nothing distinctive to match on: do not judge on content
    hay = norm(page_title) + ' || ' + norm(text[:20000])
    if w in hay:
        return True
    toks = [t for t in w.split() if len(t) > 2 and t not in _stop]
    if len(toks) < 2:
        return bool(toks) and toks[0] in hay
    hit = sum(1 for t in toks if t in hay)
    return hit / len(toks) >= 0.75


def page_title(body):
    m = re.search(r'(?is)<title[^>]*>(.*?)</title>', body)
    if m:
        return visible_text(m.group(1))
    m = re.search(r'(?is)<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)', body)
    return m.group(1) if m else ''


def gone_phrase(head):
    low = ' ' + re.sub(r'\s+', ' ', head.lower()) + ' '
    for p in GONE_PHRASES:
        if p in low:
            return p
    return ''


def is_index_target(final_url, original_url):
    """True when a redirect landed on a front door or an index rather than a page."""
    f, o = urllib.parse.urlparse(final_url or ''), urllib.parse.urlparse(original_url or '')
    if host_of(final_url) != host_of(original_url):
        return False
    path = f.path.rstrip('/').lower()
    if path in INDEX_PATHS or path + '/' in INDEX_PATHS:
        return True
    # The original path was deeper and the landed path is its first one or two segments:
    # /courses/nursing-x -> /courses is an index, not a move.
    op = o.path.rstrip('/').lower()
    if op and path and op != path and path.count('/') <= 1 and op.startswith(path):
        return True
    return False


MONEY = re.compile(r'(?:[$£€]\s?\d{2,}|\b\d{2,}\s?(?:usd|gbp|eur|sar|aed|sgd)\b)', re.I)
CERT_PAID = re.compile(
    r'certificate[^.]{0,160}?(?:[$£€]\s?\d|\b\d{2,}\s?(?:usd|gbp|eur|sar|aed)\b|\bpaid\b'
    r'|\bfee\b|\bcharge\b)', re.I)
CERT_FREE = re.compile(r'(?:free|no charge|no cost|included)[^.]{0,40}certificate|'
                       r'certificate[^.]{0,40}(?:free|no charge|no cost|included)', re.I)


def content_change(feed, rec, text):
    """The page is up but no longer says what the record claims. Flag, never remove: this
    is the owner's judgment call, and the hard filter is on the free certificate."""
    head = text[:8000]
    out = []
    if feed == 'courses' and rec.get('certificate_free'):
        if CERT_PAID.search(head) and not CERT_FREE.search(head):
            m = CERT_PAID.search(head)
            out.append(('certificate_may_be_paid',
                        f'page mentions a certificate cost: "{head[max(0, m.start() - 40):m.end() + 40]}"'))
        cost = str(rec.get('cost') or '')
        if cost.lower().startswith('free') and MONEY.search(head) and \
                re.search(r'(?:enrol|enroll|register|join now|buy)', head, re.I) and \
                not re.search(r'\bfree\b', head, re.I):
            out.append(('fee_shown_on_page', f'record says "{cost}", page shows a price'))
    if feed == 'events':
        page_money = MONEY.findall(head)
        rec_fee = ' '.join(str(rec.get(k) or '') for k in ('fee', 'cost', 'price'))
        rec_money = MONEY.findall(rec_fee)
        if rec.get('free') and page_money:
            out.append(('event_may_be_paid',
                        f'record is free, page shows {sorted(set(page_money))[:3]}'))
        elif rec_money and page_money:
            a = sorted({re.sub(r'[^0-9]', '', x) for x in rec_money})
            b = sorted({re.sub(r'[^0-9]', '', x) for x in page_money})
            if a != b:
                out.append(('fee_changed', f'record {a} vs page {b}'))
    return out


# --- the decision -----------------------------------------------------------------
def classify(feed, rec, res):
    """Turn one reading into one Verdict. Order matters: a redirect is judged before the
    title, because a page that has moved to a homepage can still mention the title in a
    list of other things."""
    url = rec['url']
    if res.error:
        if res.error_kind in NET_AMBIGUOUS:
            try:
                if host_root_fails(url):
                    return Verdict(UNKNOWN, 'host_unreachable_from_checker', res.status, url,
                                   f'{res.error_kind}: {res.error}; the host root fails the '
                                   f'same way, so this is the checker network, not the record')
            except Exception:
                pass
        if res.error_kind in NET_HARD:
            return Verdict(DEAD, res.error_kind, res.status, url, res.error)
        return Verdict(UNKNOWN, res.error_kind, res.status, url, res.error)
    status = res.status
    host = host_of(url)
    if status in HARD_STATUS:
        if host in WAF_HOSTS:
            return Verdict(UNKNOWN, 'waf_ambiguous_status', status, res.final_url,
                           f'{status} from a host that 404s live pages; not a reading')
        return Verdict(DEAD, HARD_STATUS[status], status, res.final_url, '')
    if status in UPSTREAM_STATUS:
        return Verdict(DEAD, UPSTREAM_STATUS[status], status, res.final_url, '')
    if status in SOFT_STATUS:
        return Verdict(UNKNOWN, SOFT_STATUS[status], status, res.final_url, '')
    if status is None or not (200 <= status < 300):
        return Verdict(UNKNOWN, f'http_{status}', status, res.final_url, '')
    body = res.body
    if not body or len(body) < 400:
        # A job board that answers 200 and hands over nothing to read is not the same fact as a
        # host refusing us. It is a page this reader cannot see inside - usually a client-rendered
        # shell - so it gets the unverifiable state rather than being folded into unknown, where it
        # would read like a failed read and be re-tried forever (owner, 2026-01-02).
        if feed == 'jobs':
            return Verdict(UNVERIFIABLE, 'app_shell_by_fetch', status, res.final_url,
                           f'{len(body)} bytes with nothing a reader can see; the page answered')
        return Verdict(UNKNOWN, 'empty_body', status, res.final_url, f'{len(body)} bytes')
    text = visible_text(body)
    pt = page_title(body)
    want = rec.get('title') or ''
    matched = title_match(want, pt, text)
    head = text[:6000]
    phrase = gone_phrase(head)
    moved = norm_url(res.final_url) != norm_url(url)
    if phrase and not matched:
        return Verdict(DEAD, 'soft_gone', status, res.final_url, f'page says "{phrase}"',
                       phrase)
    if moved:
        if is_index_target(res.final_url, url):
            return Verdict(DEAD, 'redirect_to_index', status, res.final_url,
                           f'{url} -> {res.final_url}')
        if host_of(res.final_url) != host_of(url) and not matched:
            return Verdict(DEAD, 'redirect_off_host', status, res.final_url,
                           f'{url} -> {res.final_url}, and the page no longer names it')
        if matched:
            return Verdict(ALIVE, 'moved_same_record', status, res.final_url,
                           f'{url} -> {res.final_url}')
        return Verdict(DEAD, 'redirect_left_record', status, res.final_url,
                       f'{url} -> {res.final_url}, no title match')
    if matched:
        return Verdict(ALIVE, 'ok', status, res.final_url, '')
    if host in SPA_HOSTS:
        return Verdict(UNKNOWN, 'spa_no_content', status, res.final_url,
                       'JavaScript shell; needs the source API')
    if phrase:
        return Verdict(DEAD, 'soft_gone', status, res.final_url, f'page says "{phrase}"',
                       phrase)
    return Verdict(UNKNOWN, 'inconclusive_no_title', status, res.final_url,
                   f'title not on page: {want[:60]!r}')


def norm_url(u):
    if not u:
        return ''
    p = urllib.parse.urlparse(u)
    path = p.path.rstrip('/') or '/'
    q = ('?' + p.query) if p.query else ''
    return f'{p.netloc.lower()}{path}{q}'


# --- source adapters ---------------------------------------------------------------
# Some sources publish their own authoritative list of what is open. For those, the list
# is the reading: it answers "is this requisition still there" without 2,000 page loads.
_ADAPTER_CACHE = {}
_ADAPTER_LOCK = threading.Lock()
ADAPTER_CACHE_PATH = os.path.join(DATA, 'adapter_cache.json')
ADAPTER_TTL = int(os.environ.get('LINKHEALTH_ADAPTER_TTL', '14400'))


def mcf_open_set():
    """MyCareersFuture's public API lists every open posting. One pass, ~25 requests,
    answers all 2,000 Singapore rows."""
    with _ADAPTER_LOCK:
        if 'mcf' in _ADAPTER_CACHE:
            return _ADAPTER_CACHE['mcf']
    # A budgeted pass runs in chunks; the list is reused from disk instead of asking the
    # API for the same 23 pages once per chunk.
    try:
        disk = load_json(ADAPTER_CACHE_PATH, {})
        hit = disk.get('mcf') or {}
        if hit.get('open') and time.time() - hit.get('at', 0) < ADAPTER_TTL:
            with _ADAPTER_LOCK:
                _ADAPTER_CACHE['mcf'] = hit['data']
            return hit['data']
    except Exception:
        pass
    seen, err, complete = {}, None, False
    t0 = time.time()
    adapter_budget = float(os.environ.get('LINKHEALTH_ADAPTER_BUDGET', '420'))
    for page in range(0, 80):
        if time.time() - t0 > adapter_budget:
            # An incomplete list must never be read as "everything else was delisted".
            err = f'list not complete after {adapter_budget:.0f}s ({len(seen)} postings)'
            break
        try:
            GATE.wait('api.mycareersfuture.gov.sg')
            req = urllib.request.Request(
                f'https://api.mycareersfuture.gov.sg/v2/jobs?search=nurse&limit=100&page={page}',
                headers={'User-Agent': UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=30) as r:
                d = json.loads(r.read().decode('utf-8', 'replace'))
        except Exception as e:
            err = f'{type(e).__name__}: {e}'
            break
        rs = d.get('results') or []
        if not rs:
            complete = True
            break
        for r in rs:
            u = r.get('uuid')
            if u:
                st = ((r.get('status') or {}).get('jobStatus') or '').lower()
                seen[u] = {'title': r.get('title') or '', 'status': st}
        time.sleep(0.2)
    if not err and not complete:
        err = 'list ended without an empty page'
    out = {'open': seen, 'error': err, 'pages': page + 1, 'complete': complete}
    with _ADAPTER_LOCK:
        _ADAPTER_CACHE['mcf'] = out
    if not err and seen:
        try:
            disk = load_json(ADAPTER_CACHE_PATH, {})
            disk['mcf'] = {'at': time.time(), 'data': out}
            save_json(ADAPTER_CACHE_PATH, disk)
        except Exception:
            pass
    return out


# --- Oracle Cloud CandidateExperience boards --------------------------------------
# Measured 2026-12-30: these boards answer every job URL with an app shell. The page returns 200
# and carries no title, so a fetch-based reading is UNKNOWN forever - 83 of 83 re-reads in one
# daytime pass came back 200-and-unreadable, and 583 served rows sat on six such hosts. The
# board's own requisition list answers in JSON and is the same record build.py builds the rows
# from, so liveness is read from the record instead of the page.
#
# The list is read WITHOUT the nurse keyword on purpose. With the keyword filter a post whose
# title was rewritten drops out of the list while the posting is still open, and absence would be
# read as a closure. Verified on that exact row 2026-12-30: "Junior Staff Nurse - Aster Medcity
# Kochi" is absent from its board's nurse-keyword list and present in the full list, still open.
ORACLE_CE_URL = re.compile(
    r'^https?://(?P<host>[^/]*\.oraclecloud\.com)/hcmUI/CandidateExperience/[^/]+/sites/'
    r'(?P<site>[^/]+)/job/(?P<id>\d+)', re.I)
ORACLE_CE_CAP = 6000          # a host bigger than this is not read in full, and says so
_ORACLE_CACHE = {}
_ORACLE_LOCK = threading.Lock()


def oracle_ce_list(host, site):
    """The board's own requisition list, read in full, once per process run.

    One list read per host replaces one page fetch per row: 583 rows on six hosts cost about
    thirty small JSON requests instead of 583 app shells that cannot be read anyway.
    """
    key = (host, site)
    with _ORACLE_LOCK:
        if key in _ORACLE_CACHE:
            return _ORACLE_CACHE[key]
    ids, end, total, err, off = {}, {}, None, None, 0
    ended_short = False
    while off < ORACLE_CE_CAP:
        finder = f'findReqs;siteNumber={site},limit=200,offset={off}'
        url = (f'https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions'
               f'?onlyData=true&expand=requisitionList&finder={urllib.parse.quote(finder)}')
        res = fetch(url)
        if res.error or res.status != 200 or not res.body:
            err = res.error or f'HTTP {res.status}'
            break
        try:
            data = json.loads(res.body)
        except Exception as e:
            err = f'{type(e).__name__}: {e}'
            break
        item = (data.get('items') or [{}])[0]
        if total is None:
            total = item.get('TotalJobsCount')
        page = item.get('requisitionList') or []
        for r in page:
            rid = str(r.get('Id'))
            ids[rid] = r.get('Title') or ''
            end[rid] = (r.get('PostingEndDate') or '')[:10] or None
        if len(page) < 200:
            ended_short = True
            break
        off += 200
    out = {'ids': ids, 'end': end, 'total': total, 'error': err,
           'complete': bool(not err and ended_short)}
    with _ORACLE_LOCK:
        _ORACLE_CACHE[key] = out
    return out


def oracle_ce_verdict(rec):
    """A verdict from the board's own requisition list, or None if this URL is not one."""
    m = ORACLE_CE_URL.match(rec.get('url') or '')
    if not m:
        return None
    L = oracle_ce_list(m.group('host').lower(), m.group('site'))
    rid = m.group('id')
    if L['error']:
        # The adapter failed. That is a checker error: no strikes, no removals.
        return Verdict(UNKNOWN, 'adapter_error', None, rec['url'],
                       f'Oracle requisition list: {L["error"]}')
    if not L['complete']:
        # A list that did not end cannot prove an absence.
        return Verdict(UNKNOWN, 'adapter_incomplete', None, rec['url'],
                       f'list read {len(L["ids"])} ids of {L["total"]} and did not end')
    if rid not in L['ids']:
        return Verdict(DEAD, 'source_delisted', None, rec['url'],
                       "absent from the board's own requisition list")
    ends = L['end'].get(rid)
    today = datetime.date.today().isoformat()
    if ends and ends < today:
        return Verdict(DEAD, 'source_closed', None, rec['url'],
                       f'board posting end date {ends}')
    return Verdict(ALIVE, 'source_listed', None, rec['url'],
                   "listed on the board's requisition list" + (f', ends {ends}' if ends else ''))


# --- Workday boards ------------------------------------------------------------------
# Measured 2026-01-02: a Workday job page answers 200 with an app shell - <title></title>, no
# readable text - so a fetch-based reading is UNKNOWN forever, which is not the same fact as a
# 429. Workday's own client API answers the liveness question in JSON: /wday/cxs/<tenant>/<site>/job/
# <path> returns jobPostingInfo for a live posting and 404 for one that is gone (verified on a live
# and a bogus id). So these rows are read from the record, like the Oracle Cloud boards.
WORKDAY_URL = re.compile(r'^https?://(?P<host>[^/]+\.myworkday(?:jobs|site)\.com)/(?P<rest>.+)', re.I)
_LOCALE = re.compile(r'^[a-z]{2}(-[A-Za-z]{2})?$')
_WORKDAY_CACHE = {}
_WORKDAY_LOCK = threading.Lock()


def workday_api_url(url):
    """The client API URL for a Workday job page, or None if this is not one."""
    m = WORKDAY_URL.match(url or '')
    if not m:
        return None
    host, rest = m.group('host').lower(), m.group('rest')
    segs = [s for s in rest.split('/') if s]
    if segs and _LOCALE.match(segs[0]):
        segs = segs[1:]
    if len(segs) >= 4 and segs[0] == 'recruiting':
        tenant, site, tail = segs[1], segs[2], segs[3:]
    elif len(segs) >= 2 and segs[1] == 'job':
        tenant, site, tail = host.split('.')[0], segs[0], segs[1:]
    else:
        return None
    if not tail or tail[0] != 'job':
        return None
    return f'https://{host}/wday/cxs/{tenant}/{site}/' + '/'.join(tail)


def workday_verdict(rec):
    """A verdict from the board's own client API, or None if this URL is not a Workday page."""
    api = workday_api_url(rec.get('url'))
    if not api:
        return None
    with _WORKDAY_LOCK:
        cached = _WORKDAY_CACHE.get(api)
    if cached is None:
        res = fetch(api)
        if res.error or res.status != 200:
            if res.status in (429, 403) or res.error_kind in ('throttled_429', 'blocked_403'):
                return Verdict(UNKNOWN, 'throttled_429', res.status, rec['url'],
                               'the board\'s client API refused this pass')
            if res.status in (404, 410):
                cached = {'gone': True}
            else:
                return Verdict(UNKNOWN, 'adapter_error', res.status, rec['url'],
                               f'Workday client API: {res.error or res.status}')
        else:
            try:
                info = (json.loads(res.body).get('jobPostingInfo') or {})
            except Exception as e:
                return Verdict(UNKNOWN, 'adapter_error', res.status, rec['url'],
                               f'Workday client API: {type(e).__name__}: {e}')
            if not info:
                return Verdict(UNKNOWN, 'adapter_error', res.status, rec['url'],
                               'the API answered without jobPostingInfo')
            cached = {'title': info.get('title') or '', 'ends': (info.get('endDate') or '')[:10] or None}
        with _WORKDAY_LOCK:
            _WORKDAY_CACHE[api] = cached
    if cached.get('gone'):
        return Verdict(DEAD, 'source_delisted', 404, rec['url'],
                       "the board's client API answers 404 for this posting")
    ends = cached.get('ends')
    if ends and ends < datetime.date.today().isoformat():
        return Verdict(DEAD, 'source_closed', 200, rec['url'], f'board posting end date {ends}')
    return Verdict(ALIVE, 'source_listed', 200, rec['url'],
                   "listed in the board's client API" + (f', ends {ends}' if ends else ''))


def adapter_verdict(rec):
    """A verdict from the source's own list, or None when no adapter owns this host."""
    host = host_of(rec['url'])
    ov = oracle_ce_verdict(rec)
    if ov is not None:
        return ov
    wv = workday_verdict(rec)
    if wv is not None:
        return wv
    if host in SPA_HOSTS and 'mycareersfuture' in host:
        data = mcf_open_set()
        if data['error']:
            # The adapter failed. That is a checker error: no strikes, no removals.
            return Verdict(UNKNOWN, 'adapter_error', None, rec['url'],
                           f'MyCareersFuture API: {data["error"]}')
        uuid = rec['url'].rstrip('/').split('/')[-1]
        hit = data['open'].get(uuid)
        if not hit:
            return Verdict(DEAD, 'source_delisted', None, rec['url'],
                           'not in the API list of open postings')
        if 'close' in hit['status'] or 'expire' in hit['status']:
            return Verdict(DEAD, 'source_closed', None, rec['url'],
                           f'API status {hit["status"]}')
        return Verdict(ALIVE, 'source_listed', None, rec['url'],
                       f'API status {hit["status"] or "open"}')
    return None


def check_record(feed, rec):
    """One record -> one Verdict. Nothing in here can raise: a bug becomes an UNKNOWN."""
    try:
        if not robots_allows(rec['url']):
            return Verdict(UNKNOWN, 'robots_disallowed', None, rec['url'], '')
        av = adapter_verdict(rec)
        if av is not None:
            return av
        if host_of(rec['url']) in UNVERIFIABLE_HOSTS:
            return Verdict(UNVERIFIABLE, 'unparseable_by_fetch', None, rec['url'],
                           'host answers with an app shell and no adapter covers it')
        res = fetch(rec['url'])
        v = classify(feed, rec, res)
        if v.kind == ALIVE and res.body:
            rec['_text'] = visible_text(res.body)[:20000]
        return v
    except Exception as e:
        return checker_error(e)


# --- feeds ------------------------------------------------------------------------
def collect(feed, jobs_file=None):
    """Every record in a feed, in the shape the checker needs."""
    out = []
    if feed == 'jobs':
        path = jobs_file or os.path.join(REPO, 'jobs', 'index.json')
        doc = load_json(path, None)
        if not doc:
            raise SystemExit(f'no jobs feed at {path}')
        for c in doc.get('countries') or []:
            for j in c.get('jobs') or []:
                if not j.get('url'):
                    continue
                out.append({'feed': 'jobs', 'id': j['id'], 'title': j.get('title') or '',
                            'url': j['url'], 'country': c.get('code'),
                            'last_checked': j.get('last_checked'),
                            'direct_link': None, 'raw': j})
        return out
    path = feed_path(feed)
    doc = load_json(path, None)
    if doc is None:
        raise SystemExit(f'no feed at {path}')
    for r in doc.get(FEED_LISTS[feed]) or []:
        if not r.get('url'):
            continue
        dl = r.get('direct_link') or r.get('apply_url')
        out.append({'feed': feed, 'id': r['id'], 'title': r.get(FEED_TITLE[feed]) or '',
                    'url': r['url'], 'direct_link': dl if dl and dl != r['url'] else None,
                    'raw': r})
    return out


def key_of(rec):
    return f"{rec['feed']}:{rec['id']}"


def parked_row(rec, st, today):
    """Is this row already known to be unreadable by fetch, on a host with no adapter?

    Re-reading it every pass spends the budget on a question the page cannot answer and leaves
    the result inside "unknown", where it reads like work in progress. Set aside by name and
    counted on its own line; re-tried after UNVERIFIABLE_RETEST_DAYS in case the host changes.
    """
    e = (st.get('records') or {}).get(key_of(rec)) or {}
    if e.get('verdict') != UNVERIFIABLE or e.get('url') != rec.get('url'):
        return False
    try:
        return (datetime.date.fromisoformat(today)
                - datetime.date.fromisoformat(e.get('last_check') or '')).days \
            < UNVERIFIABLE_RETEST_DAYS
    except Exception:
        return False


def ordered(recs, st, today):
    """Oldest check first, never-checked before that, so a budgeted pass always resumes
    where the last one stopped and nothing starves."""
    def rank(r):
        # The date the reader sees on the card, not the state file's date (2026-12-15). A record
        # whose URL changed used to rank as never-checked, so a pass spent its budget re-reading
        # rows that had a reading yesterday while the 8 December block - the block most likely to
        # hold dead listings - never came up. The feed row carries last_checked, so rank on that.
        served = r.get('last_checked') or ''
        e = st['records'].get(key_of(r)) or {}
        state_date = (e.get('last_check') or '') if e.get('url') == r['url'] else ''
        # Newest of the two: a row attempted today sinks even when the attempt produced no reading
        # (a 403 or an empty body), so one unreadable row cannot sit at the head of every pass.
        return (max(served, state_date), key_of(r))
    return sorted(recs, key=rank)


# --- applying the verdicts --------------------------------------------------------
def prune_jobs_files(keys):
    """Take removed rows out of the files the site actually serves. build.py's emit also
    filters by removed.json, so a later rebuild cannot put them back."""
    idx = os.path.join(REPO, 'jobs', 'index.json')
    doc = load_json(idx, None)
    if not doc:
        return 0
    gone = {k.split(':', 1)[1] for k in keys}
    n = 0
    for c in doc.get('countries') or []:
        keep = []
        for j in c.get('jobs') or []:
            if j.get('id') in gone:
                n += 1
            else:
                keep.append(j)
        c['jobs'] = keep
        c['count'] = len(keep)
    if not n:
        return 0
    save_compact(idx, doc)
    for c in doc.get('countries') or []:
        p = os.path.join(REPO, 'jobs', 'countries', f"{c['code']}.json")
        if os.path.exists(p):
            d = load_json(p, None) or {}
            d['jobs'] = c['jobs']
            d['count'] = c['count']
            d['generated_at'] = doc.get('generated_at')
            save_compact(p, d)
    man_p = os.path.join(REPO, 'jobs', 'manifest.json')
    man = load_json(man_p, None)
    if man:
        counts = {c['code']: c['count'] for c in doc.get('countries') or []}
        for e in man.get('countries') or []:
            e['count'] = counts.get(e['code'], 0)
        man['total'] = sum(counts.values())
        save_compact(man_p, man)
    return n


def save_compact(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf8') as f:
        f.write(json.dumps(obj, ensure_ascii=False, separators=(',', ':')))
    os.replace(tmp, path)


def prune_static_feed(feed, keys):
    """Take removed rows out of courses/events/scholarships and keep the file's shape."""
    path = feed_path(feed)
    doc = load_json(path, None)
    if not doc:
        return 0
    lst = doc.get(FEED_LISTS[feed]) or []
    gone = {k.split(':', 1)[1] for k in keys}
    keep = [r for r in lst if r.get('id') not in gone]
    n = len(lst) - len(keep)
    if n:
        doc[FEED_LISTS[feed]] = keep
        tmp = path + '.tmp'
        with open(tmp, 'w', encoding='utf8') as f:
            json.dump(doc, f, ensure_ascii=False, indent=2)
            f.write('\n')
        os.replace(tmp, path)
    return n


def restore_static_feed(feed, record):
    path = feed_path(feed)
    doc = load_json(path, None)
    if not doc:
        return False
    lst = doc.get(FEED_LISTS[feed]) or []
    if any(r.get('id') == record.get('id') for r in lst):
        return True
    lst.append(record)
    doc[FEED_LISTS[feed]] = lst
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf8') as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
        f.write('\n')
    os.replace(tmp, path)
    return True


def log_line(obj):
    with _lock:
        with open(LOG_PATH, 'a', encoding='utf8') as f:
            f.write(json.dumps(obj, ensure_ascii=False, sort_keys=True) + '\n')


# --- the sweep --------------------------------------------------------------------
def sweep(feeds, budget=900.0, jobs_file=None, dry_run=False, force=False,
          only_strikes=False):
    reset_throttles()
    started = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    today = datetime.date.today().isoformat()
    st, rm, fl = state(), removed(), flags()
    recs = []
    for f in feeds:
        recs.extend(collect(f, jobs_file=jobs_file))
    # A record already removed is not checked again here; --recheck-removed owns that.
    recs = [r for r in recs if key_of(r) not in rm]
    todo = [r for r in ordered(recs, st, today)
            if force or (st['records'].get(key_of(r)) or {}).get('last_check') != today
            or (st['records'].get(key_of(r)) or {}).get('url') != r['url']]
    if only_strikes:
        # The second reading a strike needs: only the records already carrying one.
        todo = [r for r in todo if int((st['records'].get(key_of(r)) or {}).get('strikes') or 0)]

    parked = [r for r in todo if parked_row(r, st, today)]
    if parked:
        todo = [r for r in todo if not parked_row(r, st, today)]
    summary = {'checked': 0, 'alive': 0, 'dead': 0, 'removed': 0, 'flagged': 0,
               'unknown': 0, 'unverifiable': 0, 'unverifiable_skipped': len(parked),
               'strikes': 0, 'unchecked': 0, 'by_feed': {}, 'errors': 0,
               'removals': [], 'flags': [], 'confirmed_alive': 0}
    for f in feeds:
        summary['by_feed'][f] = {'checked': 0, 'alive': 0, 'dead': 0, 'removed': 0,
                                 'flagged': 0, 'unknown': 0, 'unverifiable': 0}
    t0 = time.time()
    results = []
    # A host that answers 429 is throttling us, not closing its posts. Once one 429 comes back
    # from a host, the rest of that host's records wait for a later pass instead of spending the
    # budget re-learning the same 429: a record that was not read is not a reading.
    parked_hosts = set()
    skipped_throttled = 0

    def _host(u):
        try:
            return (urllib.parse.urlsplit(u).hostname or '').lower()
        except Exception:
            return ''

    def nxt():
        nonlocal skipped_throttled
        while True:
            r = next(it, None)
            if r is None:
                return None
            h = _host(r['url'])
            if h and (h in parked_hosts or host_throttled(h)):
                skipped_throttled += 1
                continue
            return r

    if todo:
        with ThreadPoolExecutor(max_workers=WORKERS) as ex:
            futs = {}
            it = iter(todo)
            submitted = 0
            # Keep a window in flight so the budget stops the run without a long tail.
            for _ in range(min(len(todo), WORKERS * 3)):
                r = nxt()
                if r is None:
                    break
                futs[ex.submit(check_record, r['feed'], r)] = r
                submitted += 1
            while futs:
                done = [f for f in futs if f.done()]
                if not done:
                    time.sleep(0.05)
                    if time.time() - t0 > budget:
                        for f in futs:
                            f.cancel()
                        break
                    continue
                for f in done:
                    r = futs.pop(f)
                    try:
                        v = f.result()
                    except Exception as e:
                        v = checker_error(e)
                    if v.status == 429:
                        h = _host(r['url'])
                        if h:
                            parked_hosts.add(h)
                    results.append((r, v))
                while len(futs) < WORKERS * 3 and time.time() - t0 <= budget:
                    r = nxt()
                    if r is None:
                        break
                    futs[ex.submit(check_record, r['feed'], r)] = r
                    submitted += 1
                if time.time() - t0 > budget:
                    for f in futs:
                        f.cancel()
                    futs = {}
                    break
    summary['unchecked'] = max(0, len(todo) - len(results))
    summary['throttled'] = skipped_throttled
    summary['throttled_hosts'] = sorted(parked_hosts | THROTTLED)
    # Apply in record order, single threaded: state, strikes, removals, flags.
    for rec, v in results:
        k = key_of(rec)
        e = st['records'].get(k) or {}
        if e.get('url') != rec['url']:
            e = {'url': rec['url'], 'strikes': 0}
        e.update({'last_check': today, 'verdict': v.kind, 'reason': v.reason,
                  'status': v.status, 'final_url': v.final_url})
        # Keep the last few readings: a removal has to be able to say what it stood on.
        _h = e.get('readings') or []
        _h.append({'at': today, 'verdict': v.kind, 'reason': v.reason, 'status': v.status})
        e['readings'] = _h[-5:]
        bf = summary['by_feed'][rec['feed']]
        summary['checked'] += 1
        bf['checked'] += 1
        if v.kind == ALIVE:
            e['strikes'] = 0
            e['alive_since'] = e.get('alive_since') or today
            e.pop('unknown_since', None)
            e.pop('corroborated_by', None)
            summary['alive'] += 1
            bf['alive'] += 1
            st['records'][k] = e
            if not dry_run:
                changes = content_change(rec['feed'], rec['raw'],
                                         rec.get('_text') or '')
                for kind, detail in changes:
                    prev = fl.get(k) or {}
                    fl[k] = {'feed': rec['feed'], 'id': rec['id'], 'title': rec['title'],
                             'url': rec['url'], 'flag': kind, 'detail': detail,
                             'first_seen': prev.get('first_seen') or today,
                             'last_seen': today, 'status': 'open',
                             'record': rec['raw']}
                    summary['flagged'] += 1
                    bf['flagged'] += 1
                    summary['flags'].append({'key': k, 'flag': kind, 'detail': detail,
                                             'url': rec['url']})
        elif v.kind == DEAD:
            e['strikes'] = int(e.get('strikes') or 0) + 1
            e['dead_since'] = e.get('dead_since') or today
            summary['dead'] += 1
            bf['dead'] += 1
            if e['strikes'] < STRIKES_TO_REMOVE:
                summary['strikes'] += 1
                st['records'][k] = e
                continue
            extra = None
            if v.reason in UNSTABLE_REASONS and not dry_run:
                extra = check_record(rec['feed'], rec)
                if extra.kind != DEAD:
                    summary['confirmed_alive'] += 1
                    st['records'][k] = e
                    continue
            readings = list(e.get('readings') or [])
            if extra is not None:
                readings.append({'at': today, 'verdict': extra.kind,
                                 'reason': extra.reason, 'status': extra.status})
            entry = {'feed': rec['feed'], 'id': rec['id'], 'title': rec['title'],
                     'url': rec['url'], 'failure_type': v.reason,
                     'status_class': status_class(v.reason), 'readings': readings,
                     'http_status': v.status, 'final_url': v.final_url,
                     'detail': v.detail, 'strikes': e['strikes'],
                     'removed_at': today, 'record': rec['raw']}
            summary['removed'] += 1
            bf['removed'] += 1
            summary['removals'].append({'key': k, 'feed': rec['feed'], 'id': rec['id'],
                                        'title': rec['title'], 'url': rec['url'],
                                        'failure_type': v.reason,
                                        'http_status': v.status,
                                        'final_url': v.final_url, 'detail': v.detail})
            if dry_run:
                continue
            rm[k] = entry
            log_line({'event': 'removed', 'at': started.isoformat(), **{
                x: entry[x] for x in ('feed', 'id', 'title', 'url', 'failure_type',
                                      'http_status', 'final_url', 'detail', 'strikes')}})
            st['records'][k] = e
            if rec['feed'] == 'jobs':
                prune_jobs_files([k])
            else:
                prune_static_feed(rec['feed'], [k])
        elif v.kind == UNVERIFIABLE:
            # The host answers with an app shell and no adapter covers it. Nothing here is a
            # reading and nothing here is evidence a vacancy closed: no strike, no reset, and a
            # state of its own so the count is visible instead of hiding inside "unknown".
            e['unverifiable_since'] = e.get('unverifiable_since') or today
            e.pop('unknown_since', None)
            summary['unverifiable'] += 1
            bf['unverifiable'] += 1
            st['records'][k] = e
        else:
            # UNKNOWN: the checker could not read the page. No strike, no reset, no
            # removal. This is the branch that keeps a WAF block from deleting a course.
            # The first day of the current unreadable run is remembered here and only here, so
            # the fourteen-day rule can see a run longer than the five readings kept below.
            e['unknown_since'] = e.get('unknown_since') or today
            summary['unknown'] += 1
            bf['unknown'] += 1
            if v.reason == 'checker_error':
                summary['errors'] += 1
            st['records'][k] = e
    # The narrow rule that does not read a refusal as a closure (owner, 2026-12-21): fourteen days
    # unreadable and nothing corroborating it. Runs after the readings are applied, before the save.
    age_out_unreadable(st, rm, recs, summary, started, today, dry_run=dry_run)
    if not dry_run:
        save_json(STATE_PATH, st)
        save_json(REMOVED_PATH, rm)
        save_json(FLAGS_PATH, fl)
    finished = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    summary.update({'started_at': started.isoformat(), 'finished_at': finished.isoformat(),
                    'seconds': round(time.time() - t0, 1), 'budget': budget,
                    'feeds': list(feeds), 'dry_run': dry_run,
                    'records_in_feeds': len(recs) + len([1 for k in rm]),
                    'due': len(todo)})
    if not dry_run:
        save_json(REPORT_PATH, summary)
    return summary


# --- restore ----------------------------------------------------------------------
def restore(key, reason='manual restore'):
    """Put a removed record back. The snapshot in removed.json is the whole record, so a
    provider that comes back is restored without a re-crawl."""
    rm = removed()
    if key not in rm:
        hit = [k for k, v in rm.items() if v.get('url') == key]
        if len(hit) != 1:
            return None
        key = hit[0]
    entry = rm.pop(key)
    if entry['feed'] != 'jobs':
        restore_static_feed(entry['feed'], entry['record'])
    save_json(REMOVED_PATH, rm)
    st = state()
    st['records'].pop(key, None)
    save_json(STATE_PATH, st)
    log_line({'event': 'restored', 'at': datetime.date.today().isoformat(), 'key': key,
              'url': entry.get('url'), 'reason': reason})
    return entry


def recheck_removed(limit=200, budget=300.0):
    """Look at removed records again. A record that reads ALIVE goes back on the site: the
    archive is a quarantine, not a grave."""
    rm = removed()
    reset_throttles()
    today = datetime.date.today().isoformat()
    items = sorted(rm.items(), key=lambda kv: (kv[1].get('rechecked_at') or '', kv[0]))
    items = [(k, v) for k, v in items if v.get('rechecked_at') != today][:limit]
    restored, still, unknown = [], 0, 0
    t0 = time.time()
    for k, v in items:
        if time.time() - t0 > budget:
            break
        rec = {'feed': v['feed'], 'id': v['id'], 'title': v.get('title') or '',
               'url': v['url'], 'direct_link': None, 'raw': v.get('record') or {}}
        verdict = check_record(v['feed'], rec)
        v['rechecked_at'] = today
        v['recheck_verdict'] = verdict.kind
        v['recheck_reason'] = verdict.reason
        if verdict.kind == ALIVE:
            rm.pop(k, None)
            if v['feed'] != 'jobs':
                restore_static_feed(v['feed'], v['record'])
            log_line({'event': 'restored', 'at': today, 'key': k, 'url': v['url'],
                      'reason': 'recheck found it alive: ' + verdict.reason})
            restored.append(k)
        elif verdict.kind == DEAD:
            still += 1
        else:
            unknown += 1
    save_json(REMOVED_PATH, rm)
    return {'rechecked': len(items), 'restored': restored, 'still_dead': still,
            'unknown': unknown}


# --- reporting --------------------------------------------------------------------
def print_report():
    rep = load_json(REPORT_PATH, None)
    rm, fl = removed(), flags()
    if rep:
        print(f"last pass {rep.get('finished_at')} ({rep.get('seconds')}s, budget "
              f"{rep.get('budget')}s, feeds {','.join(rep.get('feeds') or [])})")
        print(f"checked {rep['checked']} | alive {rep['alive']} | dead {rep['dead']} | "
              f"removed {rep['removed']} | flagged {rep['flagged']} | unknown "
              f"{rep['unknown']} | unverifiable {rep.get('unverifiable', 0)} "
              f"(+{rep.get('unverifiable_skipped', 0)} set aside) | first-strike "
              f"{rep['strikes']} | not reached {rep['unchecked']}")
        for f, b in (rep.get('by_feed') or {}).items():
            print(f"  {f:12s} checked {b['checked']:5d} alive {b['alive']:5d} "
                  f"dead {b['dead']:4d} removed {b['removed']:4d} "
                  f"flagged {b['flagged']:3d} unknown {b['unknown']:4d}")
    print(f"\nremoved records on file: {len(rm)}")
    for k, v in sorted(rm.items()):
        print(f"  {k}  {v.get('failure_type')} {v.get('http_status') or ''}  "
              f"{v.get('removed_at')}  {v.get('url')}")
    open_flags = {k: v for k, v in fl.items() if v.get('status') == 'open'}
    print(f"\nopen content-change flags: {len(open_flags)}")
    for k, v in sorted(open_flags.items()):
        print(f"  {k}  {v.get('flag')}  {v.get('detail')}  {v.get('url')}")
    return rep


def print_summary(s):
    print(f"linkhealth_checked {s['checked']}")
    print(f"linkhealth_alive {s['alive']}")
    print(f"linkhealth_dead {s['dead']}")
    print(f"linkhealth_removed {s['removed']}")
    print(f"linkhealth_flagged {s['flagged']}")
    print(f"linkhealth_unknown {s['unknown']}")
    print(f"linkhealth_checker_errors {s['errors']}")
    print(f"linkhealth_first_strike {s['strikes']}")
    print(f"linkhealth_not_reached {s['unchecked']}")
    print(f"linkhealth_seconds {s['seconds']}")
    for r in s['removals']:
        print(f"  REMOVED {r['feed']}:{r['id']} {r['failure_type']} "
              f"{r['http_status'] or ''} {r['url']} {r['detail']}")
    for f in s['flags']:
        print(f"  FLAGGED {f['key']} {f['flag']} {f['detail']} {f['url']}")


# --- CLI --------------------------------------------------------------------------
def main(argv=None):
    ap = argparse.ArgumentParser(description='NurseGulf link health')
    ap.add_argument('--feed', default='all',
                    help='all | courses | events | scholarships | jobs (comma separated)')
    ap.add_argument('--budget', type=float, default=900.0,
                    help='seconds of wall clock for this pass (default 900)')
    ap.add_argument('--dry-run', action='store_true',
                    help='check and report, write nothing')
    ap.add_argument('--force', action='store_true', help='re-check records checked today')
    ap.add_argument('--only-strikes', action='store_true',
                    help='re-check only records already carrying a strike (the second reading)')
    ap.add_argument('--jobs-file', default=None,
                    help='jobs feed to check (default <repo>/jobs/index.json)')
    ap.add_argument('--report', action='store_true', help='print the last pass and the files')
    ap.add_argument('--restore', default=None, help='put a removed record back by key or url')
    ap.add_argument('--recheck-removed', action='store_true',
                    help='check removed records and restore any that now work')
    ap.add_argument('--limit', type=int, default=200)
    a = ap.parse_args(argv)
    if a.report:
        print_report()
        return 0
    if a.restore:
        entry = restore(a.restore)
        print('restored ' + json.dumps(entry, ensure_ascii=False)[:400] if entry
              else 'not in removed.json: ' + a.restore)
        return 0 if entry else 1
    if a.recheck_removed:
        out = recheck_removed(limit=a.limit, budget=a.budget)
        print(json.dumps(out, indent=1))
        return 0
    feeds = list(FEEDS) if a.feed in ('all', '') else [f.strip() for f in a.feed.split(',')]
    bad = [f for f in feeds if f not in FEEDS]
    if bad:
        raise SystemExit(f'unknown feed(s) {bad}')
    s = sweep(feeds, budget=a.budget, jobs_file=a.jobs_file, dry_run=a.dry_run,
              force=a.force, only_strikes=a.only_strikes)
    print_summary(s)
    return 0


if __name__ == '__main__':
    sys.exit(main())
