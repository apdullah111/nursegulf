#!/usr/bin/env python3
"""NurseGulf official forms mirror.

Every document on the page is a real file fetched from the body that publishes it and served
from this site. No file is invented, and nothing is rewritten. Each row carries the date it was
last verified and a link to the original, so a reader holding a superseded copy can see it.

Stages, in the jobs/build.py shape:
  python3 build.py fetch1 .. fetch4   first mirror, chunked to stay under a command cap
  python3 build.py probe              conditional re-check of every document (network only)
  python3 build.py emit               apply the probe to state, write files, manifest and page
  python3 build.py all                probe then emit (what the five-hour run calls)
  FORCE=1 ignores the cache on the fetch stages.

Policy (set 7 December 2026):
  * A changed file or a 404 quarantines the row immediately, after a second probe confirms it.
    The download disappears and a warning takes its place. The new version is adopted, and the
    download restored, once the same new hash survives a whole sweep.
  * A transient fetch failure marks the file unverified and keeps serving it.
  * 403/429/406/451 and challenge pages are not a death: they never quarantine a row.
  * A superseded row that 404s is retired, not broken: NCSBN replaces editions by filename.
"""
import glob, hashlib, html, json, os, re, socket, sys, time, datetime, subprocess
from concurrent.futures import ThreadPoolExecutor

socket.setdefaulttimeout(25)

HERE = os.path.dirname(os.path.abspath(__file__))
CATALOG = os.path.join(HERE, 'catalog.json')
STATE = os.path.join(HERE, 'state.json')
LOG = os.path.join(HERE, 'log.jsonl')
CACHE = os.path.join(HERE, 'cache')
NOTICE_SNAPS = os.path.join(CACHE, 'notices')
# No FILES or QUAR: this collector writes no bytes. documents/files owns every PDF.
MANIFEST = os.path.join(HERE, 'manifest.json')
SWEEP = os.path.join(HERE, 'sweep.json')
PAGE = os.path.join(HERE, 'index.html')

# The documents collector owns the bytes and it is allowed to take a document out of the mirror -
# a publisher that forbids copying is a reason, and a withdrawal is another. This collector derives
# its download from the hash alone, which used to mean it named a file the site no longer held: the
# page kept linking a path that was gone, and the reader found out instead of the build. So ask the
# mirror, every run, whether the file is there before naming it. A row with no file offers no
# download and links its official address instead, which is where the documents page sends readers
# for the same row.
MIRROR = os.path.join(os.path.dirname(HERE), 'documents', 'files')
DOCS_CATALOG = os.path.join(os.path.dirname(HERE), 'documents', 'catalog.json')
DOCS_STATE = os.path.join(os.path.dirname(HERE), 'documents', 'state.json')


def publisher_only_prefixes():
    """Hashes of the documents the mirror does not serve any more.

    The documents collector owns the bytes and it is allowed to take one out - a publisher that
    forbids copying is a reason, and a withdrawal is another. It records that decision as link_only
    on its catalogue row. This collector derives its download from the hash alone, so without
    asking, it kept naming a file the site had stopped holding and the reader met the dead link
    instead of the build.
    """
    try:
        with open(DOCS_CATALOG, encoding='utf-8') as f:
            rows = json.load(f).get('documents', [])
        with open(DOCS_STATE, encoding='utf-8') as f:
            state = json.load(f).get('documents', {})
    except (OSError, ValueError) as e:
        # Fail closed, and fail here rather than at import. Whether a document is link-only decides
        # whether this page may name a file at all, so an unreadable catalogue is not "no exemptions
        # known" - it is "we cannot tell which rows the mirror has stopped serving", and guessing
        # either way is worse than refusing. The run says why and writes nothing.
        raise SystemExit('forms: cannot read the documents catalogue (%s); refusing to write a '
                         'manifest, because whether a row is link_only cannot be known without it'
                         % e.__class__.__name__)
    out = set()
    for r in rows:
        if not r.get('link_only'):
            continue
        sha = (state.get(r.get('url')) or {}).get('sha256') or ''
        if sha:
            out.add(sha[:16])
    return out


_PUBLISHER_ONLY = None


def documents_mirror_path(sha256, status):
    """Read at the point of use, never at import.

    A collector that reads two data files at module scope and dies there writes no manifest, and a
    job that writes no manifest commits nothing - which reads exactly like "nothing changed". The
    read belongs here, where a failure can be reported and the run can still finish.
    """
    global _PUBLISHER_ONLY
    if _PUBLISHER_ONLY is None:
        _PUBLISHER_ONLY = publisher_only_prefixes()
    if not sha256 or status not in ('ok', 'unverified'):
        return None
    name = sha256[:16] + '.pdf'
    if name[:-4] in _PUBLISHER_ONLY or not os.path.exists(os.path.join(MIRROR, name)):
        return None
    return '../documents/files/' + name

UA = {'User-Agent': 'Mozilla/5.0 (compatible; NurseGulfForms/1.0; +https://nursegulf.com/forms/)'}
PARALLEL = 4
HOST_GAP = 1.2
CHUNK = 12

# op.nysed.gov serves an incomplete TLS chain: browsers paper over it, a strict client refuses.
# Without this the seven New York forms vanish from the site on the first run.
TLS_RELAXED_HOSTS = ('www.op.nysed.gov',)
DEAD = (404, 410)
BLOCKED = (401, 403, 406, 429, 451, 503)
UNVERIFIED_AFTER = 3      # consecutive transient failures before the row is marked unverified
CONFIRM_SWEEPS = 2        # a new hash must survive this many sweeps before it is adopted
PROBE_STALE_HOURS = 6
# A page stamped with a sweep older than this is a false statement a reader can read off the page,
# and every build of the source and cf-root trees was quietly producing one. Not an env override:
# a guard that can be widened from the outside is a guard that gets widened.
MAX_PROBE_AGE_HOURS = 24
CHALLENGE = ('just a moment', 'cf-browser-verification', 'attention required', 'access denied',
             'request unsuccessful', 'enable javascript and cookies')

_host_last = {}


def now():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()


def today():
    return datetime.date.today().isoformat()


def load_json(p, default):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return default


def save_json(p, obj):
    tmp = p + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, p)


def host_of(u):
    m = re.match(r'https?://([^/]+)', u or '')
    return (m.group(1) if m else '').lower()


def throttle(host):
    t = time.time()
    wait = max(0.0, _host_last.get(host, 0) + HOST_GAP - t)
    _host_last[host] = max(t, _host_last.get(host, 0) + HOST_GAP)
    if wait:
        time.sleep(wait)


def sniff(data):
    if data[:4] == b'%PDF':
        return 'pdf'
    low = data[:4096].lower()
    if b'<!doctype html' in low or b'<html' in low:
        return 'html'
    if data[:2] == b'PK':
        return 'zip'
    return 'other'


def text_of(data):
    """Visible text of an HTML page, for notice and page tracking."""
    t = data.decode('utf-8', 'replace')
    t = re.sub(r'(?is)<(script|style|noscript)[^>]*>.*?</\1>', ' ', t)
    t = re.sub(r'(?s)<[^>]+>', ' ', t)
    t = html.unescape(t)
    return re.sub(r'\s+', ' ', t).strip()


def fetch(url, validators=None, relaxed=False, timeout=45):
    """One GET. Returns a dict; never raises. 304 comes back as status 304 with no body."""
    host = host_of(url)
    throttle(host)
    tid = f"{os.getpid()}.{time.time_ns()}"
    hdr, body = os.path.join(CACHE, f'h.{tid}'), os.path.join(CACHE, f'b.{tid}')
    args = ['curl', '-sS', '-L', '--max-time', str(timeout), '--connect-timeout', '15',
            '-A', UA['User-Agent'],
            '-H', 'Accept: text/html,application/xhtml+xml,application/pdf,application/xml;q=0.9,*/*;q=0.8',
            '-H', 'Accept-Language: en-US,en;q=0.9,ar;q=0.8',
            '-D', hdr, '-o', body,
            '-w', '%{http_code}\n%{content_type}\n%{size_download}\n%{num_redirects}\n%{url_effective}']
    if relaxed:
        args.insert(1, '-k')
    if validators:
        if validators.get('etag'):
            args += ['-H', 'If-None-Match: ' + validators['etag']]
        if validators.get('last_modified'):
            args += ['-H', 'If-Modified-Since: ' + validators['last_modified']]
    try:
        p = subprocess.run(args + [url], capture_output=True, text=True, timeout=timeout + 15)
        out = (p.stdout or '').split('\n')
        err = (p.stderr or '').strip()[:200]
    except subprocess.TimeoutExpired:
        return dict(url=url, status=0, err='timeout')
    st = int(out[0]) if out and out[0].strip().isdigit() else 0
    ct = out[1] if len(out) > 1 else ''
    size = int(out[2]) if len(out) > 2 and out[2].strip().isdigit() else 0
    final = out[4] if len(out) > 4 else url
    headers = {}
    try:
        for ln in open(hdr, encoding='utf-8', errors='replace'):
            if ':' in ln and not ln.startswith('HTTP/'):
                k, v = ln.split(':', 1)
                headers[k.strip().lower()] = v.strip()
    except OSError:
        pass
    rec = dict(url=url, status=st, ct=ct.split(';')[0], size=size, final_url=final,
               etag=headers.get('etag'), last_modified=headers.get('last-modified'), err=err)
    if st == 200 and size:
        with open(body, 'rb') as f:
            data = f.read()
        rec['sha256'] = hashlib.sha256(data).hexdigest()
        rec['kind'] = sniff(data)
        rec['head'] = data[:2000].decode('utf-8', 'replace').lower()
        if rec['kind'] == 'html':
            rec['text'] = text_of(data)[:400000]
        rec['_body'] = body
    for f in (hdr,):
        try:
            os.remove(f)
        except OSError:
            pass
    if st != 200:
        try:
            os.remove(body)
        except OSError:
            pass
    return rec


def classify(rec):
    """One word for what the network said."""
    st = rec.get('status')
    if st == 200:
        return 'ok'
    if st in DEAD:
        return 'dead'
    if st in BLOCKED:
        return 'blocked'
    if st == 0:
        return 'neterr'
    if st and 500 <= st < 600:
        return 'serverr'
    return 'other'


INTERSTITIAL_WORDING = (
    'verify you are a human', 'are you a robot', 'request blocked', 'access denied',
    'captcha', 'unusual traffic', 'checking your browser', 'enable javascript and cookies',
)


def blocked_note(rec):
    """What was actually seen, so a human can triage a blocked row without re-running the fetch.

    The word 'blocked' alone is untriageable: it cannot separate an interstitial from a PDF served
    with the wrong content-type from a redirect that landed on a landing page, and the next reader
    either ignores it or re-fetches blind. 17 December 2026: four official Prometric forms were
    quarantined as "file changed at the publisher" because any 200 was treated as a document; the
    fix makes those blocked, and this is what makes the word useful.
    """
    ct = rec.get('ct') or 'no content-type'
    head = (rec.get('head') or '').strip()
    first = ' '.join(head[:40].split()) if head else 'no body'
    hit = next((w for w in INTERSTITIAL_WORDING if w in head), None)
    if hit:
        why = 'matched "%s"' % hit
    elif rec.get('kind') == 'pdf':
        why = 'body sniffs as a PDF but the probe did not return ok'
    else:
        why = 'no known interstitial wording'
    return 'blocked: %s, first bytes "%s", %s' % (ct, first, why)


def is_challenge(rec):
    if rec.get('status') == 403 and rec.get('kind') == 'html':
        t = (rec.get('head') or '')
        return any(c in t for c in CHALLENGE)
    return False


def probe_document(doc, st):
    """Conditional fetch, with the second probe the jobs feed uses before it believes a death."""
    url = doc['url']
    prev = st.get('documents', {}).get(url, {})
    relaxed = host_of(url) in TLS_RELAXED_HOSTS
    rec = fetch(url, validators=prev if prev.get('etag') or prev.get('last_modified') else None,
                relaxed=relaxed)
    if rec['status'] == 0 and relaxed and 'SSL' in (rec.get('err') or ''):
        rec = fetch(url, relaxed=True)
    rec['tls'] = 'relaxed' if relaxed else None
    if rec['status'] == 304:
        # not modified: the publisher says our copy is current. That is a verification, not a miss.
        rec['first'] = 'ok'
        rec['not_modified'] = True
        rec['sha256'] = prev.get('sha256')
        rec['kind'] = prev.get('kind')
    else:
        rec['first'] = classify(rec)
        # A 200 IS NOT A DOCUMENT. classify() calls any status 200 'ok', and the publisher serves an
        # HTML interstitial to some automated requests, so the sha comparison below saw a different
        # body and quarantined the row as "file changed at the publisher". On 17 December that hit
        # four official Prometric forms, which flapped between quarantined and restored for an hour
        # with three different hashes recorded for one URL inside twenty minutes, while the same
        # fetch with the collector's own user-agent returned the recorded bytes every time. kind
        # already says the body is not a PDF; this is the place that has to use it.
        # It also repairs the clearing patch above: because a 200 is always 'ok', an interstitial
        # popped a note that was true and set a quarantine in the same sweep, so the rows went
        # 20 -> 7 -> 0 for the wrong reason. 'blocked' keeps the row's copy, writes an honest note,
        # and stops the adoption count resetting on every fetch.
        if rec['first'] == 'ok' and rec.get('kind') != 'pdf':
            rec['first'] = 'blocked'
    if rec['first'] in ('dead', 'ok') and rec['first'] != 'ok':
        pass
    # second probe for anything that would quarantine a row
    if rec['first'] == 'dead' or (rec['first'] == 'ok' and prev.get('sha256')
                                  and rec.get('sha256') != prev.get('sha256')):
        time.sleep(1.5)
        again = fetch(url, relaxed=relaxed)
        rec['second'] = dict(status=again.get('status'), sha256=again.get('sha256'),
                             kind=again.get('kind'), _body=again.get('_body'))
        if again.get('_body') and again['status'] == 200:
            rec['_body'] = again['_body']
            rec['sha256'] = again['sha256']
            rec['kind'] = again['kind']
        rec['confirmed'] = (classify(again) == rec['first'] and
                            (rec['first'] != 'ok' or again.get('sha256') == rec.get('sha256')))
    else:
        rec['confirmed'] = rec['first'] in ('blocked', 'neterr', 'serverr')
    return rec


def run_pool(items, fn, workers=PARALLEL):
    out = {}
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(fn, it): it for it in items}
        for f in futs:
            pass
        for f in futs:
            it = futs[f]
            try:
                out[it['url']] = f.result()
            except Exception as e:
                out[it['url']] = dict(url=it['url'], status=0, err=f'exception {e}')
    return out


# ------------------------------------------------------------------ stages

def stage_fetch(n):
    """First mirror: fetch a chunk of documents and store the bytes in the cache."""
    cat = load_json(CATALOG, {})
    st = load_json(STATE, {'documents': {}, 'pages': {}, 'version': 1})
    docs = cat['documents']
    chunk = docs[(n - 1) * CHUNK: n * CHUNK]
    if not chunk:
        print(f'fetch{n}: nothing in this chunk', file=sys.stderr)
        return
    fresh = [d for d in chunk if not st['documents'].get(d['url'], {}).get('sha256')]
    if not fresh and not os.environ.get('FORCE'):
        print(f'fetch{n}: all {len(chunk)} already mirrored, skipped', file=sys.stderr)
        return
    t0 = time.time()

    def one(doc):
        rec = fetch(doc['url'], relaxed=host_of(doc['url']) in TLS_RELAXED_HOSTS)
        if rec.get('status') == 0 and host_of(doc['url']) in TLS_RELAXED_HOSTS:
            rec = fetch(doc['url'], relaxed=True)
        rec['tls'] = 'relaxed' if host_of(doc['url']) in TLS_RELAXED_HOSTS else None
        return rec

    res = run_pool(fresh, one)
    os.makedirs(os.path.join(CACHE, 'bodies'), exist_ok=True)
    got = 0
    for doc in fresh:
        rec = res[doc['url']]
        if rec.get('status') == 200 and rec.get('sha256'):
            dest = os.path.join(CACHE, 'bodies', rec['sha256'] + ('.pdf' if rec['kind'] == 'pdf' else '.bin'))
            if rec.get('_body') and os.path.exists(rec['_body']):
                os.replace(rec['_body'], dest)
            rec['cached'] = dest
            got += 1
        elif rec.get('_body'):
            try:
                os.remove(rec['_body'])
            except OSError:
                pass
        st['documents'].setdefault(doc['url'], {})
        prev = st['documents'][doc['url']]
        # When this file was last MIRRORED, not probed. This field was called last_probe until
        # 16 December, and both the page's sweep rule and the publish audit read it as a probe: on
        # 15 December that made the audit compare a manifest's sweep against a mirror attempt and
        # call the result a probe. Nothing may read it as a probe, and nothing does any more.
        prev['last_mirror'] = now()
        prev['last_mirror_status'] = rec.get('status')
        if rec.get('status') == 200 and rec.get('sha256'):
            prev.update(sha256=rec['sha256'], bytes=rec.get('size'), ct=rec.get('ct'),
                        etag=rec.get('etag'), last_modified=rec.get('last_modified'),
                        kind=rec.get('kind'), tls=rec.get('tls'))
            prev.setdefault('first_seen', now())
            prev['last_verified'] = now()
            prev['status'] = 'ok'
            prev['fail_count'] = 0
        elif classify(rec) == 'dead':
            prev.setdefault('first_seen', None)
            prev['status'] = 'missing'
            prev['missing_at'] = now()
        elif classify(rec) in ('blocked', 'neterr', 'serverr'):
            prev.setdefault('first_seen', None)
            prev['status'] = prev.get('status', 'unverified')
            prev['fail_count'] = prev.get('fail_count', 0) + 1
        print(f"  fetch {rec.get('status')} {rec.get('kind','')} {rec.get('size',0):>8} {doc['title'][:48]}",
              file=sys.stderr)
    save_json(STATE, st)
    print(f'fetch{n}: {got}/{len(fresh)} stored in {time.time()-t0:.0f}s', file=sys.stderr)


# SCFHS pages carry two things that move without the words changing: a "Last updated" footer stamp
# that they bump whenever they touch a page, and a feedback widget that counts votes. Both were
# producing "notice changed" events with nothing changed, so they come out before hashing. The
# publisher's own stamp is kept as its own field rather than thrown away.
NOTICE_NOISE = [
    re.compile(r'Last updated:\s*\d{2}/\d{2}/\d{4}'),
    re.compile(r'\d{1,3}% of users said Yes from \d+ Feedback'),
    re.compile(r'\b\d+ (?:views|visitors)\b'),
]


def notice_text(t):
    """(the words that matter, the publisher's own last-updated stamp or None)."""
    m = re.search(r'Last updated:\s*(\d{2}/\d{2}/\d{4})', t or '')
    updated = m.group(1) if m else None
    for rx in NOTICE_NOISE:
        t = rx.sub(' ', t or '')
    return ' '.join(t.split()), updated


def first_delta(old, new):
    """The first chunk that actually differs, so a notice change is reportable as words."""
    def chunks(t):
        return [c.strip() for c in re.split(r'\n|\s\|\s', t) if c.strip()]
    a, b = chunks(old), chunks(new)
    for x, y in zip(a, b):
        if x != y:
            return f'was "{x[:110]}", now "{y[:110]}"'
    if len(a) != len(b):
        tail = b[len(a):] if len(b) > len(a) else a[len(b):]
        return f'{abs(len(b) - len(a))} block(s) {"added" if len(b) > len(a) else "dropped"}: "{tail[0][:110]}"'
    return 'the same blocks, reordered'


def stage_probe():
    """Conditional re-check of every document and every notice page. Network only."""
    cat = load_json(CATALOG, {})
    st = load_json(STATE, {'documents': {}, 'pages': {}, 'version': 1})
    docs = cat['documents']
    t0 = time.time()
    res = run_pool(docs, lambda d: probe_document(d, st))
    for d in docs:
        rec = res[d['url']]
        if rec.get('_body') and os.path.exists(rec['_body']):
            os.makedirs(os.path.join(CACHE, 'bodies'), exist_ok=True)
            dest = os.path.join(CACHE, 'bodies', (rec.get('sha256') or 'x') + '.pdf')
            os.replace(rec['_body'], dest)
            rec['cached'] = dest
        rec.pop('_body', None)
        rec.pop('head', None)
        rec.pop('text', None)
    # notice and page text, so a warning that changes is noticed too
    pgs = [dict(url=n['url'], id=n['id']) for n in cat['notices'] if n.get('url')]
    pres = run_pool(pgs, lambda p: fetch(p['url']), workers=3)
    for p in pgs:
        r = pres[p['url']]
        r.pop('_body', None)
        r.pop('head', None)
        if r.get('text'):
            # a notice page is tracked by its words, not its bytes: nonces and timestamps change
            # on every request and would otherwise report a change every five hours
            words, updated = notice_text(r['text'])
            r['text_sha'] = hashlib.sha256(words.encode('utf-8')).hexdigest()
            r['publisher_updated'] = updated
            # keep the words themselves, so a change is reported as the sentence that moved
            # rather than as a hash nobody can read
            os.makedirs(NOTICE_SNAPS, exist_ok=True)
            snap = os.path.join(NOTICE_SNAPS, p['id'] + '.txt')
            if os.path.exists(snap):
                old = open(snap, encoding='utf-8').read()
                if old != words:
                    r['text_delta'] = first_delta(old, words)
            with open(snap, 'w', encoding='utf-8') as f:
                f.write(words)
        r.pop('text', None)
    save_json(os.path.join(CACHE, 'probe.json'),
              dict(at=now(), seconds=round(time.time() - t0, 1), documents=res, notices=pres))
    ok = sum(1 for r in res.values() if r.get('first') == 'ok')
    print(f'probe: {len(docs)} documents in {time.time()-t0:.0f}s, {ok} answered 200', file=sys.stderr)
    for d in docs:
        r = res[d['url']]
        if r.get('first') != 'ok':
            print(f"  probe {r.get('status')} {r.get('first')} {d['title'][:50]}", file=sys.stderr)


def notice_transition(prev, r, vts, ts, day, n):
    """One notice's state transition, with the SAME confirm sweep the document path uses.

    A notice used to adopt a new text_sha on any 200. That made one blocked read enough to record a
    challenge page as the previous words, and the next real read then published a "notice changed"
    row quoting the block page - a false claim to a reader, from the same family as the four Prometric
    documents. The CHALLENGE marker guard was the only defence and it has never fired on live traffic,
    so it was protecting by shape rather than by rule.

    The cost is stated here so nobody removes it without knowing what it buys: a genuine notice change
    is reported one sweep later than it used to be, because it must be seen twice. CONFIRM_SWEEPS is
    the same constant the document path uses - one rule, one number, one state shape
    (pending_sha256 / pending_count), so the next person reads one mechanism and not two.
    """
    events = []
    status = r.get('status')
    if status == 200 and r.get('text_sha'):
        new = r['text_sha']
        old = prev.get('text_sha')
        if not old:
            prev.update(text_sha=new, last_verified=vts, status='ok')
            prev.pop('pending_sha256', None)
            prev.pop('pending_count', None)
        elif new == old:
            prev['last_verified'] = vts
            prev['status'] = 'ok'
            prev.pop('pending_sha256', None)
            prev.pop('pending_count', None)
        else:
            if prev.get('pending_sha256') == new:
                prev['pending_count'] = prev.get('pending_count', 0) + 1
            else:
                prev['pending_sha256'] = new
                prev['pending_count'] = 1
            prev['last_verified'] = vts
            if prev['pending_count'] >= CONFIRM_SWEEPS:
                events.append(dict(ts=ts, date=day, event='notice-changed', id=n['id'],
                                   title=n['title'], url=n['url'],
                                   detail=('the words on the page carrying this notice changed'
                                           + (': ' + r['text_delta'] if r.get('text_delta') else '')),
                                   before=old, after=new))
                prev['previous_sha256'] = old
                prev['text_sha'] = new
                prev['status'] = 'ok'
                prev.pop('pending_sha256', None)
                prev.pop('pending_count', None)
            else:
                # The baseline stays where it was: an unconfirmed change is a candidate, not a fact.
                prev['status'] = 'changed'
        if r.get('publisher_updated'):
            prev['publisher_updated'] = r['publisher_updated']
    elif status in BLOCKED:
        prev.update(blocked_at=ts, status='blocked')
    elif status == 0:
        prev['status'] = prev.get('status') or 'unverified'
    return events


def load_manifest_base():
    """The manifest this sweep diffs against, and which state it was in.

    Returns (manifest, state) where state is:
      'present'  a manifest with documents in it - the normal case, restored from the actions cache
                 or carried in by the publish
      'empty'    the file exists but carries no documents, which is a full re-diff wearing the
                 clothes of a manifest
      'absent'   no file at all - a cold cache, or a first run
    The distinction is the point: a sweep that diffs against nothing and a sweep that finds nothing
    changed produce the same count, and only one of them is a measurement. Whoever reads the record
    needs to know which one they are looking at.
    """
    doc = load_json(MANIFEST, None)
    if not isinstance(doc, dict):
        return {}, 'absent'
    docs = doc.get('documents')
    if not isinstance(docs, list) or not docs:
        return doc, 'empty'
    return doc, 'present'


def sweep_stamp(probe, prev_manifest):
    """What the page prints as "last sweep", and which producer that value came from.

    Returns (probe_at, probe_source):

      'probe'     a probe ran in this emit; this is the time it finished
      'manifest'  no probe this emit; the manifest already in this tree records the sweep that
                  produced the page it replaces, and the carry puts main's copy here before a build

    With neither, the field is empty and no producer is named, and the page prints no sweep at all.

    Two fallbacks used to sit here and both are gone, because both dated the page from the wrong
    event. max(last_probe) over state was called "the newest probe already on record", but
    last_probe is written by the mirror stage: it records when a file was FETCHED, and it is called
    last_mirror now. max(last_verified) is a per-row read, written by that same mirror stage as well
    as by an emit, so it is evidence that a document was read and not that a sweep completed. A page
    that prints either of them claims a sweep it cannot name; a page that prints nothing claims only
    what it can prove.
    """
    at = (probe or {}).get('at')
    if at:
        return at, 'probe'
    recorded = (prev_manifest or {}).get('probe_at')
    if isinstance(recorded, str) and recorded:
        return recorded, 'manifest'
    # THE STAMP IS THE LAST NAMED SWEEP, AND IT IS THE FALLBACK, NOT THE PRIMARY. The manifest is
    # about to live in the actions cache rather than the published tree, and a build on the other
    # branch regenerates this page from whatever base the carry could give it - which can be none.
    # The stamp is a few dozen bytes carrying the one fact the page needs from the collector, so a
    # tree with no base still dates the page from a sweep that actually happened instead of losing
    # the line. It is read only when neither a probe nor a manifest can name one: if it ever becomes
    # the usual source, the record says so through probe_source and that is a defect to look at.
    stamp = load_json(SWEEP, {})
    if isinstance(stamp, dict) and isinstance(stamp.get('probe_at'), str) and stamp['probe_at']:
        return stamp['probe_at'], 'stamp'
    return '', None


def stage_emit():
    """Apply the probe to state, write the files, the manifest and the page. No network."""
    cat = load_json(CATALOG, {})
    st = load_json(STATE, {'documents': {}, 'pages': {}, 'version': 1})
    # The mirror stamp is renamed, not merely re-documented: `last_probe` was written by the mirror
    # stage, so a state file that still carries that name is renamed in place here, where the state
    # file is written. A field named for a probe that holds a mirror attempt is what made the sweep
    # rule and the publish audit reason about the wrong event on 15 December.
    for row in st['documents'].values():
        if 'last_probe' in row:
            row.setdefault('last_mirror', row.pop('last_probe'))
        if 'last_probe_status' in row:
            row.setdefault('last_mirror_status', row.pop('last_probe_status'))
    probe = load_json(os.path.join(CACHE, 'probe.json'), {})
    # THE BUILD DOES NOT RENDER /forms/ FROM STATE IT DOES NOT HAVE (main, 23 December 2026).
    # A build has no probe: forms/cache/probe.json belongs to the sweep, and the sweep is the only
    # renderer that ever has the live state. This emit used to render anyway - from the manifest and
    # state.json in the tree - and that is how pages.dev came to serve a notice dated 22 December, and
    # then 19 December, from a commit whose own page said 23 December: two renderers, one of them
    # reading a state file the tree does not carry, disagreeing about a field that needs one answer.
    # So with no probe this writes NOTHING: not the page, not the manifest, not the state. The page a
    # build ships is the one the sweep committed to main, which the publisher places in dist, and the
    # manifest stays the collector's diff base instead of being overwritten by its own stale copy.
    # The sweep still writes all three, and the guards below still refuse a sweep whose probe is old.
    if not probe.get('at'):
        print('forms: no probe this emit - leaving the committed page, manifest and state exactly as '
              'they are; the sweep is the only renderer with the state to date this page', file=sys.stderr)
        return
    if st.get('notice_hash') != 2:
        # first run under the normalised hash: re-baseline instead of reporting 21 false changes
        for pg in st.get('pages', {}).values():
            pg.pop('text_sha', None)
        st['notice_hash'] = 2
    docs = {d['url']: d for d in cat['documents']}
    # No forms/files directory is created: nothing is written into it any more.
    entries = []
    events = []
    ts = now()
    # last_verified records when the publisher was actually checked, so it follows the probe
    # that produced the result, not the moment this ran. A bare emit after a stale probe must
    # not re-date every row.
    vts = probe.get('at') or ts
    # What the page prints as "last sweep", and which producer wrote it: a probe this run, or the
    # sweep the manifest already in this tree records. Nothing else - see sweep_stamp().
    prev, base_state = load_manifest_base()
    given = prev  # the manifest this tree was handed; `prev` is reused per page further down
    base_rows = len(prev.get('documents') or [])
    base_probe_at = prev.get('probe_at') or None
    probe_at, probe_source = sweep_stamp(probe, prev)
    # A DIFF BASE THAT IS MISSING IS NOT A DIFF THAT IS EMPTY. The manifest is the record a sweep
    # compares against; it is restored from the actions cache before this runs, and a cache can be
    # evicted. When it is absent every row is compared against nothing, which is a full re-diff, not
    # "nothing changed" - and the two look identical in a count. So the state is named in the record
    # this run writes and printed on the way, and a cold base is visible in the output rather than
    # inferred from a number that happens to look quiet.
    if base_state == 'absent':
        print('forms: diff base ABSENT - no manifest in the tree and none restored from cache. This run '
              'compares every row against nothing and reports the whole set as it now stands; it is not '
              'a "nothing changed" sweep.', file=sys.stderr)
    elif base_state == 'empty':
        print('forms: diff base EMPTY - the manifest is present but carries no documents. Same '
              'consequence as absent: this run is a full re-diff.', file=sys.stderr)
    else:
        print(f'forms: diff base present, {base_rows} row(s), sweep {base_probe_at or "unnamed"}',
              file=sys.stderr)
    # Refuse rather than print an old date. A tree whose collector state is a week old should fail
    # its build: the carry puts main's manifest in the tree before the build, so a healthy tree
    # never reaches this, and a tree that does is one whose page would have lied to a reader.
    if probe_at:
        probe_age = (datetime.datetime.now(datetime.timezone.utc)
                     - datetime.datetime.fromisoformat(probe_at)).total_seconds() / 3600
        if probe_age > MAX_PROBE_AGE_HOURS:
            raise SystemExit(
                f'refusing to write /forms/: the newest sweep this tree can name is {probe_at} '
                f'({probe_age:.1f}h old, from {probe_source}), so the page would tell a reader the '
                f'documents were re-checked then. Carry main\'s forms/manifest.json into the tree '
                f'before building, or run the collector.')
    age = (datetime.datetime.now(datetime.timezone.utc)
           - datetime.datetime.fromisoformat(vts)).total_seconds() / 3600 if probe.get('at') else None
    if age is not None and age > PROBE_STALE_HOURS:
        print(f'warn: probe is {age:.1f}h old; last_verified follows the probe, not this run',
              file=sys.stderr)

    def log(event, doc, detail='', before=None, after=None):
        events.append(dict(ts=ts, date=today(), event=event, id=doc.get('id'),
                           title=doc.get('title'), url=doc.get('url'), detail=detail,
                           before=before, after=after))

    # A COLD RUNNER IS NOT A FAILED SWEEP. The collector's own state is what carries first_seen
    # between runs, and a fresh runner starts without it: no cache had ever saved one, because a
    # cache save is a post step and a failed job skips it. The manifest this sweep diffs against
    # carries the same record per row, so when the state has nothing for a document, the previous
    # manifest is where that document's history comes from. Nothing is invented: a row with no
    # record in either place keeps none, and is dealt with below.
    base_by_url = {r.get('url'): r for r in (prev.get('documents') or []) if r.get('url')}
    for d in cat['documents']:
        u = d['url']
        s = st['documents'].setdefault(u, {})
        if not s and u in base_by_url:
            b = base_by_url[u]
            for k in ('sha256', 'bytes', 'ct', 'etag', 'last_modified', 'kind', 'tls',
                      'first_seen', 'last_verified', 'status', 'previous_sha256',
                      'previous_verified', 'pending_sha256', 'pending_count', 'blocked_at',
                      'fail_count', 'publisher_updated'):
                if b.get(k) is not None:
                    s[k] = b[k]
        r = probe.get('documents', {}).get(u) or {}
        first = r.get('first')
        status = s.get('status', 'pending')

        # A note explains the LAST probe. When the latest probe came back with a definitive answer
        # from the publisher, the note is describing something that is no longer true and has to go.
        # It was only ever written, never cleared: on 17 Dec 2026 that left 20 of the 47 /forms/ rows
        # reading status ok beside a note saying the last probe was refused, and four of those notes
        # carried text ("content-type text/html, body does not begin with %PDF") that this collector
        # no longer produces at all, so nothing could ever have removed them. Cleared here, at the one
        # point every path passes through, so a branch added later cannot leave a stale note behind.
        if first in ('ok', 'dead'):
            s.pop('last_probe_note', None)
            s.pop('blocked_at', None)

        if first == 'ok' and r.get('sha256'):
            new = r['sha256']
            old = s.get('sha256')
            if not old:
                # first sight
                s.update(sha256=new, bytes=r.get('size'), ct=r.get('ct'), etag=r.get('etag'),
                         last_modified=r.get('last_modified'), kind=r.get('kind'), tls=r.get('tls'))
                s.setdefault('first_seen', vts)
                s['last_verified'] = vts
                s['status'] = 'ok'
                s['fail_count'] = 0
                s.pop('pending_sha256', None)
                s.pop('pending_count', None)
            elif new == old:
                s['last_verified'] = vts
                s['fail_count'] = 0
                s['etag'] = r.get('etag') or s.get('etag')
                s['last_modified'] = r.get('last_modified') or s.get('last_modified')
                if status != 'ok':
                    log('restored', d, 'matches the publisher again')
                    s['status'] = 'ok'
                s.pop('pending_sha256', None)
                s.pop('pending_count', None)
            else:
                # a real change: confirmed by the second probe?
                if s.get('pending_sha256') == new:
                    s['pending_count'] = s.get('pending_count', 0) + 1
                else:
                    s['pending_sha256'] = new
                    s['pending_count'] = 1
                if s['pending_count'] >= CONFIRM_SWEEPS and r.get('kind') == 'pdf':
                    log('adopted', d, 'new version confirmed across sweeps', old, new)
                    s['previous_sha256'] = old
                    s['previous_verified'] = s.get('last_verified')
                    s.update(sha256=new, bytes=r.get('size'), ct=r.get('ct'), etag=r.get('etag'),
                             last_modified=r.get('last_modified'), kind=r.get('kind'))
                    s['last_verified'] = vts
                    s['status'] = 'ok'
                    s['fail_count'] = 0
                    s.pop('pending_sha256', None)
                    s.pop('pending_count', None)
                else:
                    log('quarantined', d, 'file changed at the publisher', old, new)
                    s['status'] = 'changed'
                    s['changed_at'] = ts
                    s['last_verified'] = vts
        elif first == 'dead':
            if d.get('superseded'):
                if status != 'retired':
                    log('retired', d, 'superseded edition no longer published (expected)')
                s['status'] = 'retired'
                s['missing_at'] = ts
            else:
                if status != 'missing':
                    log('quarantined', d, 'no longer at the published address (404)')
                s['status'] = 'missing'
                s['missing_at'] = ts
        elif first in ('blocked',):
            s['blocked_at'] = ts
            s['last_probe_note'] = blocked_note(r)
            s['fail_count'] = s.get('fail_count', 0) + 1
            if s.get('status') in (None, 'pending'):
                s['status'] = 'unverified'
        elif first in ('neterr', 'serverr'):
            s['fail_count'] = s.get('fail_count', 0) + 1
            s['last_probe_note'] = first
            if s.get('fail_count', 0) >= UNVERIFIED_AFTER and s.get('status') == 'ok':
                log('unverified', d, f'no successful fetch in {s["fail_count"]} sweeps')
                s['status'] = 'unverified'
            elif s.get('status') in (None, 'pending'):
                s['status'] = 'unverified'
        # fall back to what we know if there was no probe at all
        if s.get('status') == 'pending' and s.get('sha256'):
            s['status'] = 'ok'

        # This collector carries no bytes. documents/files owns every PDF - its collector fetches
        # it, names it by the hash prefix and serves it - and this page links to that copy. The
        # block that used to live here moved the fetched bytes into forms/files and linked to its
        # own copy, which is how the same document came to be served twice and how any rebuild
        # repointed every download back at a duplicate. A download is now derived from the hash
        # alone, so it cannot name a file this repository does not hold.
        s['file'] = None

        entries.append(dict(
            id=d['id'], pathway=d['pathway'], step=d['step'], step_title=d['step_title'],
            group=d.get('group'), group_idx=d.get('group_idx'), group_source=d.get('group_source'),
            title=d['title'], title_page=d.get('title_page'),
            format=d['format'], url=u, publishing_page=d.get('publishing_page'),
            sha256=s.get('sha256'), bytes=s.get('bytes'), content_type=s.get('ct'),
            first_seen=s.get('first_seen'), last_verified=s.get('last_verified'),
            previous_sha256=s.get('previous_sha256'), status=s.get('status'),
            superseded=bool(d.get('superseded')), edition=d.get('edition'),
            tls=s.get('tls'),
            # The documents section owns the bytes, so the download points there. A document whose
            # version changed, went missing or was retired offers no download at all until the new
            # version has survived a whole sweep, which is the same rule as before - only the place
            # the bytes live changed.
            download=documents_mirror_path(s.get('sha256'), s.get('status')),
            note=d.get('note') or '',
            unverified_since=(s.get('blocked_at') if s.get('fail_count', 0) >= UNVERIFIED_AFTER else None),
        ))

    # notices: verify the page they sit on where the host lets us
    notices = []
    for n in cat['notices']:
        r = (probe.get('notices') or {}).get(n['url']) or {}
        prev = st['pages'].get(n['url'], {})
        events.extend(notice_transition(prev, r, vts, ts, today(), n))
        st['pages'][n['url']] = prev
        notices.append(dict(n, last_verified=prev.get('last_verified'),
                            publisher_updated=prev.get('publisher_updated'),
                            state=prev.get('status', 'unknown')))

    # one row per file, not per address: two URLs can serve the same bytes
    seen = {}
    for e in entries:
        if e['sha256'] and e['sha256'] in seen and e['status'] == 'ok':
            seen[e['sha256']]['also_at'] = (seen[e['sha256']].get('also_at') or []) + [e['url']]
            e['_dup'] = True
        elif e['sha256']:
            seen[e['sha256']] = e
    entries = [e for e in entries if not e.pop('_dup', False)]

    # assertions before anything is written
    ids = [e['id'] for e in entries]
    if len(ids) != len(set(ids)):
        raise SystemExit('duplicate document ids in the manifest')
    # A row the documents collector has taken out of the mirror is ok without a download here: its
    # link goes to the publisher, which is the whole point of link_only. Everything else that is ok
    # must name a file this repository serves, which is what this check was written for. Without the
    # first clause the collector refused to write a manifest at all, so the sweep failed before its
    # commit and the job went silent - a gate that was right about the old world and wrong about the
    # new one.
    pub_only = publisher_only_prefixes()
    bad = [e['id'] for e in entries
           if e['status'] in ('ok',) and not e['download']
           and (e.get('sha256') or '')[:16] not in pub_only]
    if bad:
        raise SystemExit(f'{len(bad)} rows are ok but have no file: {bad[:5]}')
    # ONE REFUSAL DOES NOT VOID THE SWEEP. A row that did not answer and has no record anywhere is
    # a row with no date to show, and writing one would put a verification in front of a reader
    # that did not happen. So it stays on the page as what it is - not checked, no earlier record -
    # and it is named in the output and recorded under left_out, so the sweep's own record says
    # which rows it could not describe. The other rows are not made to fail for it. A sweep that
    # could describe none of them is still a failed sweep, and says so.
    left_out = [dict(id=e['id'], url=e['url'], status=e['status'])
                for e in entries if not (e['first_seen'] and e['last_verified'])]
    # AN EMIT THAT RAN NO PROBE RENDERS THE MANIFEST IT WAS GIVEN (main, 23 December 2026). Every
    # status below is derived from this tree's collector state, and the carry deliberately does not
    # supply that state - it supplies the manifest, which is the record the sweep decided. Re-deriving
    # from a tree that has no state therefore overwrites the truth it was given: on 23 December the
    # Cloudflare build turned a manifest saying 45 verified and 1 taken down into one saying 46
    # verified and none, and the primary host told readers a document was verified that the sweep had
    # already found taken down. So when no probe ran here, the manifest already in the tree is the
    # answer: its documents, its statuses, its counts, its dates. Derivation happens only when there
    # is nothing to render, which is the cold path, and that path is unchanged.
    if not probe.get('at') and (given.get('documents') or []):
        entries = [dict(e) for e in given['documents']]
        counts = dict(given.get('counts') or {})
        left_out = [dict(r) for r in (given.get('left_out') or [])]
        # THE NOTICES ARE ON THE PAGE TOO (main, 23 December 2026). They are derived from this tree's
        # page state, which the carry does not supply either - so the same emit that renders the
        # manifest's documents re-derived each notice's "page checked" date from a stale state and put
        # 22 December beside 23 December on the other host. The manifest already carries the notices the
        # sweep decided; render those. A notice the catalog gained since the sweep appears at the next
        # probe, which is the same rule the documents follow.
        if given.get('notices') is not None:
            notices = [dict(n) for n in (given.get('notices') or [])]
        print(f'forms: no probe this emit - rendering the manifest already in the tree '
              f'({len(entries)} row(s), {counts}) instead of re-deriving it from state',
              file=sys.stderr)
    else:
        if left_out:
            print(f'forms: {len(left_out)} row(s) did not answer and have no record of being verified '
                  f'before; they are on the page as not checked rather than failing the sweep: '
                  f'{[r["id"] for r in left_out][:5]}', file=sys.stderr)
            if len(left_out) == len(entries):
                raise SystemExit(
                    f'refusing to write /forms/: not one of {len(entries)} documents could be checked '
                    'or has a record, which is a failed sweep wearing the shape of a quiet one')

        counts = {}
        for e in entries:
            counts[e['status']] = counts.get(e['status'], 0) + 1
        # the headline numbers must account for every document. A status with no term in the line would
        # silently drop a document from the arithmetic, and a dropped document reads exactly like a fine one.
        accounted = sum(counts.get(k, 0) for k in
                        ('ok', 'unverified', 'changed', 'missing', 'retired', 'pending'))
        if accounted != len(entries):
            raise SystemExit(f'counts do not add up: {accounted} rows against {len(entries)} documents '
                             f'({counts})')

    manifest = dict(
        generated_at=ts,
        diff_base=dict(state=base_state, rows=base_rows, probe_at=base_probe_at),
        probe_at=probe_at,
        probe_source=probe_source,
        policy=dict(recheck_hours=5, confirm_sweeps=CONFIRM_SWEEPS,
                    unverified_after=UNVERIFIED_AFTER,
                    changed='removed at once, restored when the new version survives a sweep'),
        counts=counts,
        documents=entries,
        left_out=left_out,
        pages=[dict(p) for p in cat['pages']],
        notices=notices,
        log=[],
    )

    # append the log, then keep the newest 200 for the page
    with open(LOG, 'a', encoding='utf-8') as f:
        for ev in events:
            f.write(json.dumps(ev, ensure_ascii=False) + '\n')
    hist = []
    if os.path.exists(LOG):
        for ln in open(LOG, encoding='utf-8'):
            try:
                hist.append(json.loads(ln))
            except Exception:
                pass
    if not hist:
        start = dict(ts=ts, date=today(), event='mirror-start', id=None, url=None,
                     title=f'{len(entries)} documents mirrored for the first time',
                     detail='Every file below was fetched from the body that publishes it and is served from this site.')
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(json.dumps(start, ensure_ascii=False) + '\n')
        hist = [start]
    manifest['log'] = list(reversed(hist[-200:]))

    save_json(MANIFEST, manifest)
    st['last_emit'] = ts
    save_json(STATE, st)
    with open(PAGE, 'w', encoding='utf-8') as f:
        f.write(render_page(manifest).replace('@@SITE@@', site_origin()))
    # THE STAMP IS WRITTEN HERE, IN THE SAME STEP THAT WRITES THE PAGE, so the date on the page and
    # the date in the stamp cannot disagree. And it is written ONLY when this run can name a sweep:
    # a failed or skipped sweep leaves the previous stamp untouched, because a stale honest date is
    # worth more than a current dishonest one.
    if probe_at:
        save_json(SWEEP, dict(probe_at=probe_at, source=probe_source, written_at=ts))
    print(json.dumps(counts), f'{len(entries)} rows, {len(events)} transitions', file=sys.stderr)


# ------------------------------------------------------------------ page

def esc(s):
    return html.escape(s or '', quote=True)


def when_date(d):
    """A stored ISO date or datetime, as '7 Dec 2026'."""
    if not d:
        return ''
    if len(d) == 10:
        return when(d + 'T00:00:00+00:00')
    return when(d)


def when(iso):
    if not iso:
        return 'never'
    try:
        d = datetime.datetime.fromisoformat(iso.replace('Z', '+00:00'))
        return d.strftime('%-d %b %Y')
    except Exception:
        return iso[:10]


def when_utc(iso):
    """A stored ISO datetime as '15 Dec 2026, 06:39 UTC'.

    The sweep stamp carries the time as well as the day. A day-granular stamp cannot show that a
    cadence slipped, which is exactly what the five-hour promise hid, and it cannot tell a reader
    whether a sweep happened this morning or last night."""
    if not iso:
        return ''
    try:
        d = datetime.datetime.fromisoformat(iso.replace('Z', '+00:00'))
        if d.tzinfo is not None:
            d = d.astimezone(datetime.timezone.utc)
        return d.strftime('%-d %b %Y, %H:%M UTC')
    except Exception:
        return iso[:16].replace('T', ' ')


FMT_LABEL = {'pdf-print': 'PDF · print & sign', 'pdf-read': 'PDF · reference',
             'online': 'Online', 'webpage': 'Web page', 'web-tool': 'Web tool',
             'login': 'In your account', 'notice': 'Notice'}

STEP_FALLBACK = {0: 'Before anything U.S.', 1: 'State board of nursing',
                 2: 'TruMerit (CGFNS) credentials evaluation', 3: 'English proficiency',
                 4: 'NCLEX registration, scheduling and exam day', 5: 'VisaScreen',
                 6: 'Immigration', 7: 'Licence, verification and renewal'}


def row(e):
    st = e['status']
    sup = '<span class="fg-chip fg-chip-sup">Superseded</span>' if e['superseded'] else ''
    ed = f'<span class="fg-chip">{esc(e["edition"])}</span>' if e.get('edition') else ''
    title = esc(e['title'])
    if e.get('also_at'):
        title += f'<span class="fg-note">The same file is also served at {esc(", ".join(e["also_at"]))}</span>'
    fmt = f'<span class="fg-badge fg-b-{e["format"].replace("-", "")}">{esc(FMT_LABEL.get(e["format"], e["format"]))}</span>'
    kb = f'{e["bytes"]//1024} KB' if e.get('bytes') else ''

    if st in ('ok', 'unverified') and e['download']:
        extra = 'could not re-check' if st == 'unverified' else f'sha256 {esc((e["sha256"] or "")[:12])}'
        dl = (f'<a class="fg-dl" href="{esc(e["download"])}" download>Download'
              f'<span class="fg-note">{kb} · {extra}</span></a>')
    elif st in ('changed', 'missing', 'retired'):
        dl = '<span class="fg-none">Taken down</span>'
    else:
        dl = '<span class="fg-none">Not mirrored</span>'

    state = ''
    if st == 'changed':
        state = (f'<div class="fg-warn"><strong>Removed {when(e["last_verified"])}.</strong> '
                 'The publisher is now serving a different file at this address. Our copy is down '
                 'until the new version is confirmed, so nobody downloads a file we cannot vouch for. '
                 'The original link still works.</div>')
    elif st == 'missing':
        state = (f'<div class="fg-warn"><strong>Removed {when(e["last_verified"])}.</strong> '
                 'This address no longer serves the document. If it has moved, the publisher\'s page '
                 'is where it will reappear.</div>')
    elif st == 'retired':
        state = ('<div class="fg-retired">This edition has been replaced and is no longer published. '
                 'Kept in the list so an old copy can be recognised as old.</div>')
    elif st == 'unverified':
        state = (f'<div class="fg-soft">We could not re-check this file. The copy offered is the one '
                 f'last seen on {when(e["last_verified"])}.</div>')
    if not e['last_verified']:
        # A ROW WE HAVE NEVER VERIFIED HAS NO DATE, AND IT DOES NOT BORROW ONE. It stays on the
        # page - a document missing from the list is harder to notice than one labelled unknown,
        # and an absence is not more honest than a labelled unknown - and it says what is true:
        # this sweep could not check it, and no earlier sweep recorded one either.
        state = ('<div class="fg-soft">Not verified yet. This sweep could not reach the '
                 'publisher, and there is no earlier record of this document.</div>')
    if e['superseded'] and st == 'ok':
        state += '<div class="fg-retired">Superseded edition. A newer one is listed above.</div>'

    ver = (f'<span class="fg-ver">{when(e["last_verified"])}</span>' if e['last_verified']
           else '<span class="fg-ver fg-ver-off">not checked</span>')
    return (f'<tr class="fg-row fg-{st}">'
            f'<td class="fg-t">{title}{sup}{ed}{state}</td>'
            f'<td class="fg-f">{fmt}</td>'
            f'<td class="fg-v">{ver}</td>'
            f'<td class="fg-a">{dl}</td>'
            f'<td class="fg-o"><a href="{esc(e["url"])}" target="_blank" rel="noopener">Official original</a></td>'
            f'</tr>')


def page_row(p):
    """A page or portal on the pathway. Linked, never mirrored: there is no file to hold."""
    fmt = f'<span class="fg-badge fg-b-{p["format"].replace("-", "")}">{esc(FMT_LABEL.get(p["format"], p["format"]))}</span>'
    if p['format'] == 'login':
        where = '<span class="fg-none">Filled in your own account</span>'
        note = ('<span class="fg-note">Generated inside TruMerit Connect for each applicant. '
                'It cannot be downloaded by anyone, including us.</span>')
    else:
        where = '<span class="fg-none">\u2014</span>'
        note = ''
    url = p.get('url') or p.get('portal_url')
    if p['format'] == 'login':
        label = esc(p.get('portal_label') or 'Official original')
    elif p.get('address_status') == 'none':
        label = 'No public address'
    else:
        label = 'Official original'
    return (f'<tr class="fg-row fg-page">'
            f'<td class="fg-t">{esc(p["title"])}{note}</td>'
            f'<td class="fg-f">{fmt}</td>'
            f'<td class="fg-v"><span class="fg-ver fg-ver-off">linked only</span></td>'
            f'<td class="fg-a">{where}</td>'
            f'<td class="fg-o"><a href="{esc(url)}" target="_blank" rel="noopener">{label}</a></td>'
            f'</tr>')


def site_origin():
    """The site's address, read from the one place it is written down.

    scripts/site.mjs holds SITE_ORIGIN and SITE_PATH, and every canonical link, JSON-LD @id and
    sitemap entry in the build is derived from them. This generator used to hardcode the address in
    ten links of its own - the icon, the canonical, the forms stylesheet and the nav - which made a
    second copy of it, so a domain move would have had to find them. The template carries @@SITE@@
    where the address goes and the page is written with it substituted, so there is one source and
    this module refuses rather than guessing if it is missing.
    """
    path = os.path.join(HERE, '..', 'scripts', 'site.mjs')
    try:
        src = open(path, encoding='utf-8').read()
    except OSError:
        raise SystemExit('forms/build.py: scripts/site.mjs is missing, and it is where the site address lives')
    origin = re.search(r"export const SITE_ORIGIN = '([^']+)'", src)
    spath = re.search(r"export const SITE_PATH = '([^']*)'", src)
    if not origin or not spath:
        raise SystemExit('forms/build.py: scripts/site.mjs no longer exports SITE_ORIGIN and SITE_PATH')
    return (origin.group(1) + spath.group(1)).rstrip('/')


def site_stylesheet():
    """The stylesheet the rest of the site is using right now.

    The build hashes the CSS filename, so a hardcoded name goes stale on the next build and the page
    ships unstyled. Read the href the site's own pages carry; fall back to whatever index-*.css exists.
    """
    for probe in ('pathway/snle/index.html', 'index.html'):
        try:
            s = open(os.path.join(HERE, '..', probe), encoding='utf-8').read(300000)
        except OSError:
            continue
        m = re.search(r'href="(/nursegulf/assets/index-[^"]+\.css)"', s)
        if m:
            return m.group(1)
    try:
        cands = sorted(glob.glob(os.path.join(HERE, '..', 'assets', 'index-*.css')))
        if cands:
            return '/nursegulf/assets/' + os.path.basename(cands[-1])
    except Exception:
        pass
    return '/nursegulf/assets/index-DEg-at43.css'


def render_page(m):
    docs = list(m['documents'])
    pages = list(m['pages'])
    counts = m['counts']
    ok = counts.get('ok', 0)
    changed = counts.get('changed', 0)
    removed = counts.get('missing', 0) + counts.get('missing', 0)
    unver = counts.get('unverified', 0)
    retired = counts.get('retired', 0)
    total = len(docs)

    def step_block(pathway, step):
        rows = [d for d in docs if d['pathway'] == pathway and d['step'] == step]
        links = [p for p in pages if p['pathway'] == pathway and p['step'] == step]
        if not rows and not links:
            return ''
        rows.sort(key=lambda d: (d['superseded'], d['title'].lower()))
        title = (rows + links)[0]['step_title'] or STEP_FALLBACK.get(step, '')
        groups = {}
        for item in sorted(rows + links, key=lambda x: (x.get('group_idx') if x.get('group_idx') is not None else 99)):
            groups.setdefault(item.get('group') or '', []).append(item)
        body = ''
        for g, items in groups.items():
            if g:
                src = next((i.get('group_source') for i in items if i.get('group_source')), None)
                srcbit = (f' <a class="fg-gsrc" href="{esc(src)}" target="_blank" rel="noopener">forms page</a>'
                          if src else '')
                body += f'<tr class="fg-grp"><th colspan="5">{esc(g)}{srcbit}</th></tr>'
            for it in items:
                body += row(it) if 'status' in it else page_row(it)
        label = f'Step {step}' if step is not None else 'Also'
        nfiles, nlinks = len(rows), len(links)
        meta = f'{nfiles} file{"s" if nfiles != 1 else ""}' + (
            f' · {nlinks} link{"s" if nlinks != 1 else ""}' if nlinks else '')
        if not nfiles:
            meta += ' · nothing to download on this step'
        return (f'<article class="pw-step" id="{pathway}-step-{step}">'
                f'<div class="pw-step-head"><span class="pw-n">{esc(label)}</span>'
                f'<h3>{esc(title)}</h3></div>'
                f'<p class="fg-stepmeta">{esc(meta)}</p>'
                f'<div class="pw-tablewrap"><table class="pw-table fg-table"><thead><tr>'
                f'<th>Document</th><th>Format</th><th>Last verified</th><th>From NurseGulf</th><th>Publisher</th>'
                f'</tr></thead><tbody>{body}</tbody></table></div></article>')

    def pathway_block(pid, name, steps, blurb):
        blocks = ''.join(step_block(pid, s) for s in steps)
        n = len([d for d in docs if d['pathway'] == pid])
        return (f'<section class="pw-sec" id="{pid}"><h2>{esc(name)}</h2>'
                f'<p class="fg-intro">{n} documents on this path, each served from this site or linked '
                f'to the body that publishes it where the publisher does not allow a copy. '
                f'{esc(blurb)}</p>{blocks}</section>')

    notice_cards = []
    for n in m['notices']:
        if n.get('published'):
            datebit = f'<span class="fg-date">{esc(when(n["published"] + "T00:00:00+00:00"))}</span>'
        else:
            datebit = '<span class="fg-date fg-date-none">undated</span>'
        if n.get('last_verified'):
            seen = f'page checked {when(n.get("last_verified"))}'
        elif n.get('state') == 'blocked':
            seen = 'publisher blocks automated checks'
        else:
            seen = 'page not re-checked'
        notice_cards.append(
            f'<article class="fg-notice"><div class="fg-nhead">{datebit}'
            f'<span class="fg-src">{esc(n.get("source"))}</span></div>'
            f'<h3>{esc(n["title"])}</h3><p>{esc(n.get("summary"))}</p>'
            f'<div class="fg-nfoot"><a href="{esc(n["url"])}" target="_blank" rel="noopener">Read it at the publisher</a>'
            f'<span class="fg-seen">{esc(seen)}</span></div></article>')

    log_rows = ''.join(
        f'<li><span class="fg-date">{esc(when_date(e.get("date")))}</span>'
        f'<span class="fg-ev fg-ev-{esc(e.get("event"))}">{esc(e.get("event"))}</span>'
        f'<span>{esc(e.get("title"))}</span>'
        f'<span class="fg-detail">{esc(e.get("detail"))}</span></li>'
        for e in m['log'][:24])

    # The sweep segment is dropped when there is no probe; the counts are not. Written as two
    # expressions because a trailing conditional on one long concatenation would blank the whole
    # stamp, which is what the first version of this change did.
    sweep = f' · last sweep {when_utc(m["probe_at"])}' if m.get('probe_at') else ''
    stamp = (f'{total} documents · {ok} verified · {unver} awaiting re-check · '
             f'{changed} taken down · {removed} removed at the publisher · {retired} retired editions'
             + sweep)

    return '''<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#0f766e" />
<link rel="icon" type="image/svg+xml" href="@@SITE@@/favicon.svg" />
<title>Official forms and documents, mirrored and re-checked · NurseGulf</title>
<meta name="description" content="Every official form and document on the Saudi SNLE and US NCLEX paths, served from NurseGulf or linked to the body that publishes it where the publisher does not allow a copy, with the date it was last verified." />
<link rel="canonical" href="@@SITE@@/forms/" />
<link rel="stylesheet" href="''' + site_stylesheet() + '''" />
<link rel="stylesheet" href="@@SITE@@/forms/forms.css" />
</head>
<body>
<nav class="pw-snav" aria-label="Pathways"><a class="pw-snav-brand" href="@@SITE@@/">NurseGulf</a><span class="pw-snav-links"><a href="@@SITE@@/pathways/">Pathways</a><a href="@@SITE@@/pathway/egypt/">The Egyptian paperwork</a><a href="@@SITE@@/pathway/snle/">Saudi SNLE</a><a href="@@SITE@@/pathway/nclex/">US NCLEX-RN</a><a href="@@SITE@@/pathway/india/">Sitting the NCLEX in India</a><a href="@@SITE@@/forms/" aria-current="page">Official forms</a></span></nav>
<main class="pw">
<header class="pw-head">
<span class="pw-kicker">Official forms</span>
<h1>Every official form, dated, and linked to the body that publishes it</h1>
<p class="pw-lede">These are the documents the Saudi and US regulators actually publish. Most are mirrored here and served from this site; the rest are linked to the body that publishes them where the publisher does not allow a copy. Each row shows the day we last checked it and links to the original, so if you are holding an older copy you can see that a newer one exists.</p>
<p class="pw-stamp">''' + esc(stamp) + '''</p>
</header>

<nav class="pw-toc fg-toc" aria-label="On this page"><a href="#snle"><span>1</span>Saudi SNLE</a><a href="#nclex"><span>2</span>US NCLEX-RN</a><a href="#warnings"><span>3</span>Warnings and notices</a><a href="#changes"><span>4</span>What has changed</a></nav>

''' + pathway_block('snle', 'Saudi SNLE', [1, 2, 3, 4, 5],
                     'Step 4 has no downloadable form at all: the Saudi and Egyptian portals handle it online.') + '''
''' + pathway_block('nclex', 'US NCLEX-RN', [0, 1, 2, 3, 4, 5, 6, 7],
                     'Two TruMerit forms are generated inside your own account and cannot be mirrored by anyone.') + '''

<section class="pw-sec" id="warnings">
<h2>Official warnings and notices</h2>
<p class="fg-intro">Published by the bodies themselves. We do not turn these into advice; we quote what they say and point you at the page it came from.</p>
<div class="fg-notices">''' + ''.join(notice_cards) + '''</div>
</section>

<section class="pw-sec" id="changes">
<h2>What has changed</h2>
<p class="fg-intro">Every file we take down, restore or replace is recorded here with its date, so a document that disappears from the list above is never a mystery.</p>
<ul class="fg-log">''' + (log_rows or '<li class="fg-empty">Nothing has changed since this mirror started.</li>') + '''</ul>
</section>

<p class="pw-note-block">Files are re-checked with conditional requests, so an unchanged file costs almost nothing to verify. A file that changes at the publisher is removed from this page at once and stays down until the new version has survived a whole sweep; a publisher that merely refuses automated checks (403 or 429, which several government sites do to anything that is not a browser) never takes a file down, and the date shown is the last time we did read it. Nothing here replaces the publisher's own page.</p>
</main>
</body>
</html>
'''


STAGES = ['fetch1', 'fetch2', 'fetch3', 'fetch4', 'probe', 'emit']


def main():
    os.makedirs(CACHE, exist_ok=True)
    args = [a for a in sys.argv[1:] if a]
    if not args:
        print(__doc__)
        return
    names = STAGES if args[0] == 'all' else args
    for n in names:
        t0 = time.time()
        if n.startswith('fetch'):
            stage_fetch(int(n[5:]))
        elif n == 'probe':
            stage_probe()
        elif n == 'emit':
            stage_emit()
        else:
            raise SystemExit(f'unknown stage {n}')
        print(f'stage {n} ok {time.time()-t0:.1f}s', file=sys.stderr)


if __name__ == '__main__':
    main()
