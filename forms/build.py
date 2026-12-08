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
FILES = os.path.join(HERE, 'files')
QUAR = os.path.join(FILES, 'quarantine')
MANIFEST = os.path.join(HERE, 'manifest.json')
PAGE = os.path.join(HERE, 'index.html')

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
        prev['last_probe'] = now()
        prev['last_probe_status'] = rec.get('status')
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


def sweep_stamp(probe, st):
    """The time the page calls its last sweep, or None when nothing has ever been checked.

    A probe's own finish time when a probe ran; otherwise the newest verification already in
    state, because a bare emit re-derives the page from state and must not re-date it. The last
    resort is None, not this run's clock: `ts` used to end this chain, and a first emit on an empty
    tree would then print its own build time as the sweep. render_page() turns None into "never
    swept" rather than a borrowed date.

    Its own function so the rule can be exercised without running an emit: see forms/test_stamp.py.
    """
    return (probe.get('at')
            or max((d.get('last_verified') or '' for d in st.get('documents', {}).values()), default='')
            or None)


def stage_emit():
    """Apply the probe to state, write the files, the manifest and the page. No network."""
    cat = load_json(CATALOG, {})
    st = load_json(STATE, {'documents': {}, 'pages': {}, 'version': 1})
    probe = load_json(os.path.join(CACHE, 'probe.json'), {})
    if st.get('notice_hash') != 2:
        # first run under the normalised hash: re-baseline instead of reporting 21 false changes
        for pg in st.get('pages', {}).values():
            pg.pop('text_sha', None)
        st['notice_hash'] = 2
    docs = {d['url']: d for d in cat['documents']}
    os.makedirs(FILES, exist_ok=True)
    os.makedirs(QUAR, exist_ok=True)
    entries = []
    events = []
    ts = now()
    # last_verified records when the publisher was actually checked, so it follows the probe
    # that produced the result, not the moment this ran. A bare emit after a stale probe must
    # not re-date every row.
    vts = probe.get('at') or ts
    probe_at = sweep_stamp(probe, st)
    age = (datetime.datetime.now(datetime.timezone.utc)
           - datetime.datetime.fromisoformat(vts)).total_seconds() / 3600 if probe.get('at') else None
    if age is not None and age > PROBE_STALE_HOURS:
        print(f'warn: probe is {age:.1f}h old; last_verified follows the probe, not this run',
              file=sys.stderr)

    def log(event, doc, detail='', before=None, after=None):
        events.append(dict(ts=ts, date=today(), event=event, id=doc.get('id'),
                           title=doc.get('title'), url=doc.get('url'), detail=detail,
                           before=before, after=after))

    for d in cat['documents']:
        u = d['url']
        s = st['documents'].setdefault(u, {})
        r = probe.get('documents', {}).get(u) or {}
        first = r.get('first')
        status = s.get('status', 'pending')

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
            s['last_probe_note'] = 'blocked'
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

        # move bytes into place
        want = s.get('sha256')
        target = os.path.join(FILES, (want or '')[:16] + '.pdf') if want else None
        if want and target and not os.path.exists(target):
            cand = os.path.join(CACHE, 'bodies', want + '.pdf')
            if os.path.exists(cand):
                os.replace(cand, target)
        if want and r.get('cached') and os.path.exists(r['cached']) and not os.path.exists(target):
            os.replace(r['cached'], target)
        s['file'] = os.path.basename(target) if (target and os.path.exists(target)) else None
        if s['status'] in ('changed', 'missing', 'retired') and s['file']:
            # remove it from the site: the download goes, a warning takes its place
            try:
                os.replace(target, os.path.join(QUAR, os.path.basename(target)))
            except OSError:
                pass
            s['file'] = None
            s['quarantined_file'] = os.path.basename(target)

        entries.append(dict(
            id=d['id'], pathway=d['pathway'], step=d['step'], step_title=d['step_title'],
            group=d.get('group'), group_idx=d.get('group_idx'), group_source=d.get('group_source'),
            title=d['title'], title_en=d.get('title_en'), title_page=d.get('title_page'),
            format=d['format'], url=u, publishing_page=d.get('publishing_page'),
            sha256=s.get('sha256'), bytes=s.get('bytes'), content_type=s.get('ct'),
            first_seen=s.get('first_seen'), last_verified=s.get('last_verified'),
            previous_sha256=s.get('previous_sha256'), status=s.get('status'),
            superseded=bool(d.get('superseded')), edition=d.get('edition'),
            tls=s.get('tls'), download=(f"files/{s['file']}" if s.get('file') else None),
            note=d.get('note') or '',
            unverified_since=(s.get('blocked_at') if s.get('fail_count', 0) >= UNVERIFIED_AFTER else None),
        ))

    # notices: verify the page they sit on where the host lets us
    notices = []
    for n in cat['notices']:
        r = (probe.get('notices') or {}).get(n['url']) or {}
        prev = st['pages'].get(n['url'], {})
        if r.get('status') == 200 and r.get('text_sha'):
            if prev.get('text_sha') and prev['text_sha'] != r['text_sha']:
                events.append(dict(ts=ts, date=today(), event='notice-changed', id=n['id'],
                                   title=n['title'], url=n['url'],
                                   detail=('the words on the page carrying this notice changed'
                                           + (': ' + r['text_delta'] if r.get('text_delta') else '')),
                                   before=prev['text_sha'], after=r['text_sha']))
            prev.update(text_sha=r['text_sha'], last_verified=vts, status='ok')
            if r.get('publisher_updated'):
                prev['publisher_updated'] = r['publisher_updated']
        elif r.get('status') in BLOCKED:
            prev.update(blocked_at=ts, status='blocked')
        elif r.get('status') == 0:
            prev['status'] = prev.get('status') or 'unverified'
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
    bad = [e['id'] for e in entries if e['status'] in ('ok',) and not e['download']]
    if bad:
        raise SystemExit(f'{len(bad)} rows are ok but have no file: {bad[:5]}')
    missing_meta = [e['id'] for e in entries if not (e['first_seen'] and e['last_verified'])]
    if missing_meta:
        raise SystemExit(f'{len(missing_meta)} rows have no first_seen/last_verified')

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
        probe_at=probe_at,
        policy=dict(recheck_hours=5, confirm_sweeps=CONFIRM_SWEEPS,
                    unverified_after=UNVERIFIED_AFTER,
                    changed='removed at once, restored when the new version survives a sweep'),
        counts=counts,
        documents=entries,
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
        f.write(render_page(manifest))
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


FMT_LABEL = {'pdf-print': 'PDF · print & sign', 'pdf-read': 'PDF · reference',
             'online': 'Online', 'webpage': 'Web page', 'web-tool': 'Web tool',
             'login': 'In your account', 'notice': 'Notice'}

STEP_FALLBACK = {0: 'Before anything U.S.', 1: 'State board of nursing',
                 2: 'TruMerit (CGFNS) credentials evaluation', 3: 'English proficiency',
                 4: 'NCLEX registration, scheduling and exam day', 5: 'VisaScreen',
                 6: 'Immigration', 7: 'Licence, verification and renewal'}


def documents_map():
    """sha256 -> the Documents card that holds this file, and url -> card for rows without a hash.

    The two catalogues share the hashes because they are the same bytes, so the hash is a real
    identity rather than a title match. A pathway page hands out no files any more: each row sends
    the reader to its card in Documents.
    """
    by_sha, by_url = {}, {}
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, '..', 'documents', 'manifest.json')
    try:
        m = json.load(open(path, encoding='utf-8'))
    except (OSError, ValueError):
        return by_sha, by_url
    for d in m.get('documents', []):
        if d.get('sha256'):
            by_sha[d['sha256']] = d['id']
        if d.get('url'):
            by_url[d['url']] = d['id']
        for alt in d.get('also_at') or []:
            by_url[alt] = d['id']
    return by_sha, by_url


DOCS_BY_SHA, DOCS_BY_URL = documents_map()
DOCS_HREF = '/nursegulf/documents/#d-'


def row(e):
    st = e['status']
    sup = '<span class="fg-chip fg-chip-sup">Superseded</span>' if e['superseded'] else ''
    ed = f'<span class="fg-chip">{esc(e["edition"])}</span>' if e.get('edition') else ''
    # The visible heading is English: the regulator's own English title where it publishes one,
    # otherwise a plain translation of its Arabic one. The Arabic stays in the manifest and in the
    # file names so the document is still identifiable against the original.
    title = esc(e.get('title_en') or e['title'])
    if e.get('also_at'):
        title += f'<span class="fg-note">The same file is also served at {esc(", ".join(e["also_at"]))}</span>'
    fmt = f'<span class="fg-badge fg-b-{e["format"].replace("-", "")}">{esc(FMT_LABEL.get(e["format"], e["format"]))}</span>'
    kb = f'{e["bytes"]//1024} KB' if e.get('bytes') else ''

    card = DOCS_BY_SHA.get(e.get('sha256') or '') or DOCS_BY_URL.get(e['url'])
    if st in ('ok', 'unverified') and card:
        extra = 'could not re-check' if st == 'unverified' else f'sha256 {esc((e["sha256"] or "")[:12])}'
        dl = (f'<a class="fg-dl" href="{DOCS_HREF}{esc(card)}">Get it in Documents'
              f'<span class="fg-note">{kb} · {extra}</span></a>')
    elif st in ('ok', 'unverified') and e['download']:
        dl = '<span class="fg-none">Not in Documents yet</span>'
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
    if e['superseded'] and st == 'ok':
        state += '<div class="fg-retired">Superseded edition. A newer one is listed above.</div>'

    ver = (f'<span class="fg-ver">{when(e["last_verified"])}</span>' if e['last_verified']
           else '<span class="fg-ver fg-ver-off">not checked</span>')
    return (f'<tr class="fg-row fg-{st}">'
            f'<td class="fg-t" data-label="Document">{title}{sup}{ed}{state}</td>'
            f'<td class="fg-f" data-label="Format">{fmt}</td>'
            f'<td class="fg-v" data-label="Last verified">{ver}</td>'
            f'<td class="fg-a" data-label="From NurseGulf">{dl}</td>'
            f'<td class="fg-o" data-label="Publisher">{esc(host_of(e["url"]))}</td>'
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
            f'<td class="fg-t" data-label="Document">{esc(p.get("title_en") or p["title"])}{note}</td>'
            f'<td class="fg-f" data-label="Format">{fmt}</td>'
            f'<td class="fg-v" data-label="Last verified"><span class="fg-ver fg-ver-off">linked only</span></td>'
            f'<td class="fg-a" data-label="From NurseGulf">{where}</td>'
            f'<td class="fg-o" data-label="Publisher"><a href="{esc(url)}" target="_blank" rel="noopener">{label}</a></td>'
            f'</tr>')


SITE_CSS_PLACEHOLDER = '/nursegulf/assets/index-__HASH__.css'

# The page is generated here and served inside the site's own build, so it sits on the boundary
# between two pipelines: this one names a file, that one renames it on every deploy. A href baked in
# at generation time is therefore wrong from the first deploy after the commit, and a plausible
# wrong href is the worst possible outcome, because the diff looks fine and the page ships unstyled.
# So this never guesses: it uses the href only when the file it names is actually in the tree, and
# otherwise writes SITE_CSS_PLACEHOLDER, which keeps the same shape so the site's prerender step (the
# one that re-points this page at the bundle it just wrote) still recognises and replaces it, and
# which is visibly a placeholder to anyone who reads the HTML before that step has run.
def site_stylesheet():
    """The site stylesheet this tree is serving, or None when that cannot be established."""
    for probe in ('index.html', 'pathway/snle/index.html'):
        try:
            s = open(os.path.join(HERE, '..', probe), encoding='utf-8').read(300000)
        except OSError:
            continue
        for m in re.finditer(r'href="(/nursegulf/assets/index-[^"]+\.css)"', s):
            href = m.group(1)
            if os.path.exists(os.path.join(HERE, '..', 'assets', href.rsplit('/', 1)[-1])):
                return href
    try:
        cands = sorted(glob.glob(os.path.join(HERE, '..', 'assets', 'index-*.css')))
    except Exception:
        cands = []
    if len(cands) == 1:
        return '/nursegulf/assets/' + os.path.basename(cands[0])
    return None


# Tokens and primitives, copied from the site's own :root and base rules. Inline and unhashed, so the
# page stays readable, on-brand and free of horizontal overflow even when the site stylesheet is
# missing, which is exactly the state a stale asset hash produces. The real stylesheet still wins
# wherever it loads, because these rules come before it and carry the same specificity.
BASE_CSS = """<style>
:root{--c-bg:#070d10;--c-bg-2:#0a1418;--c-surface:rgba(220,238,242,.045);--c-surface-2:rgba(220,238,242,.07);--c-line:rgba(220,238,242,.1);--c-line-strong:rgba(220,238,242,.18);--c-ink:#dceef2;--c-ink-2:#aac4c8;--c-ink-3:#7f979b;--c-accent:#139487;--c-accent-bright:#2dd4bf;--c-accent-deep:#0f766e;--c-accent-soft:rgba(19,148,135,.16);--c-warn:#f5b761;--c-danger:#f87171;--c-ok:#34d399;--bg:var(--c-bg);--bg-2:var(--c-bg-2);--surface:var(--c-surface);--surface-2:var(--c-surface-2);--line:var(--c-line);--line-strong:var(--c-line-strong);--ink:var(--c-ink);--ink-2:var(--c-ink-2);--ink-3:var(--c-ink-3);--teal:var(--c-accent);--teal-bright:var(--c-accent-bright);--teal-2:var(--c-accent-deep);--teal-soft:var(--c-accent-soft);--amber:var(--c-warn);--red:var(--c-danger);--green:var(--c-ok);/* type steps mirrored from src/tokens.css: this page is a standalone document and cannot link the built stylesheet, whose asset name is hashed on every build. Values are identical to tokens.css and are the only copy of the scale outside it. */--fs-micro:11px;--fs-meta:12px;--fs-small:13px;--fs-body:15px;--fs-lead:16px;--fs-card:17px;--fs-sec:20px;--fs-page:30px;--fs-page-l:36px;--fs-display:52px}
html{-webkit-text-size-adjust:100%;color-scheme:dark}
body{margin:0;background:var(--c-bg);color:var(--c-ink);font:var(--fs-lead)/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:var(--c-accent-bright);text-decoration:none}a:hover{text-decoration:underline}
h1,h2,h3,h4{line-height:1.25;margin:0 0 .5em;font-weight:700}
h1{font-size:clamp(var(--fs-page),4vw,var(--fs-page-l));letter-spacing:-.01em}h2{font-size:var(--fs-sec);margin-top:1.6em}h3{font-size:var(--fs-card)}h4{font-size:var(--fs-lead)}
img,svg{max-width:100%;height:auto}
.pw{padding:16px 14px 44px;max-width:1080px;margin:0 auto}
.pw-snav{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:10px 14px;border-bottom:1px solid var(--c-line);font-size:var(--fs-small)}
.pw-snav-brand{font-weight:700;color:var(--c-ink)}
.pw-snav-links{display:flex;flex-wrap:wrap;gap:6px 14px}
.pw-head{margin:18px 0 24px}
.pw-kicker{display:block;font-size:var(--fs-meta);letter-spacing:.12em;text-transform:uppercase;color:var(--c-ink-3);font-weight:700;margin-bottom:8px}
.pw-lede{font-size:var(--fs-body);line-height:1.65;color:var(--c-ink-2);max-width:70ch;margin:0 0 12px}
.pw-stamp{font-size:var(--fs-meta);color:var(--c-ink-3);margin:0}
.pw-sec{margin:30px 0 0}
.pw-toc{display:flex;flex-wrap:wrap;gap:8px;font-size:var(--fs-small);margin:0 0 24px}
.pw-toc a span{margin-right:5px;color:var(--c-ink-3)}
.pw-step{margin:0 0 22px;padding:14px;border:1px solid var(--c-line);border-radius:14px;background:var(--c-surface)}
.pw-step-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin-bottom:8px}
.pw-tablewrap{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:8px 7px;border-bottom:1px solid var(--c-line);vertical-align:top;overflow-wrap:break-word}
th{font-size:var(--fs-meta);text-transform:uppercase;letter-spacing:.06em;color:var(--c-ink-3)}
.pw-note-block{margin:30px 0 0;padding:14px;border:1px solid var(--c-line);border-radius:14px;font-size:var(--fs-small);line-height:1.6;color:var(--c-ink-3);background:var(--c-surface)}
@media (max-width:640px){.pw-tablewrap{overflow-x:visible}.pw-table,.pw-table tbody,.pw-table tr,.pw-table td{display:block;width:auto}.pw-table thead{display:none}.pw-table tr{border-bottom:1px solid var(--c-line);padding:12px 0}.pw-table tr:last-child{border-bottom:0}.pw-table td{border-bottom:0;padding:0 0 8px}.pw-table td:last-child{padding-bottom:0}.pw-table td:first-child{font-weight:700;font-size:var(--fs-body);padding-bottom:10px}.pw-table td[data-label]:not(:first-child)::before{content:attr(data-label);display:block;font-size:var(--fs-micro);letter-spacing:.1em;text-transform:uppercase;font-weight:700;color:var(--c-ink-3);margin-bottom:3px}}
</style>"""


def notice_link(n):
    """A notice whose source is a document on this site points at its card, not at the file."""
    card = DOCS_BY_URL.get(n.get('url') or '')
    if card:
        return f'<a href="{DOCS_HREF}{esc(card)}">Read it in Documents</a>'
    return (f'<a href="{esc(n.get("url") or "")}" target="_blank" rel="noopener">'
            f'Read it at the publisher</a>')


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
        meta = f'{nfiles} document{"s" if nfiles != 1 else ""}' + (
            f' · {nlinks} link{"s" if nlinks != 1 else ""}' if nlinks else '')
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
                f'<p class="fg-intro">{n} documents on this path. Each one sits in '
                f'<a href="/nursegulf/documents/">Documents</a>, served from this site, with the body '
                f'that publishes it and the day it was last read. {esc(blurb)}</p>{blocks}</section>')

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
            f'<h4>{esc(n["title"])}</h4><p>{esc(n.get("summary"))}</p>'
            f'<div class="fg-nfoot">{notice_link(n)}'
            f'<span class="fg-seen">{esc(seen)}</span></div></article>')

    log_rows = ''.join(
        f'<li><span class="fg-date">{esc(when_date(e.get("date")))}</span>'
        f'<span class="fg-ev fg-ev-{esc(e.get("event"))}">{esc(e.get("event"))}</span>'
        f'<span>{esc(e.get("title"))}</span>'
        f'<span class="fg-detail">{esc(e.get("detail"))}</span></li>'
        for e in m['log'][:24])

    # "last sweep <date>" only when a sweep happened. when() returns "never" for an absent value,
    # and "last sweep never" is a sentence nobody should have to read: say it plainly instead.
    swept = (f'last sweep {when(m["probe_at"])}' if m.get('probe_at')
             else 'never swept, every date below is the publisher\'s own')
    stamp = (f'{total} documents · {ok} verified · {unver} awaiting re-check · '
             f'{changed} taken down · {removed} removed at the publisher · {retired} retired editions · '
             f'{swept}')

    return '''<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#0f766e" />
<link rel="icon" type="image/svg+xml" href="/nursegulf/favicon.svg" />
<title>Official forms and documents, mirrored and re-checked · NurseGulf</title>
<meta name="description" content="Every official form and document on the Saudi SNLE and US NCLEX paths, served from NurseGulf with the date it was last verified and a link to the body that publishes it. Re-checked every five hours." />
<link rel="canonical" href="/nursegulf/forms/" />
''' + BASE_CSS + '''
<link rel="stylesheet" href="''' + (site_stylesheet() or SITE_CSS_PLACEHOLDER) + '''" data-site-css />
<link rel="stylesheet" href="/nursegulf/forms/forms.css" />
</head>
<body>
<nav class="pw-snav" aria-label="Pathways"><a class="pw-snav-brand" href="/nursegulf/">NurseGulf</a><span class="pw-snav-links"><a href="/nursegulf/pathways/">Pathways</a><a href="/nursegulf/pathway/egypt/">The Egyptian paperwork</a><a href="/nursegulf/pathway/snle/">Saudi SNLE</a><a href="/nursegulf/pathway/nclex/">US NCLEX-RN</a><a href="/nursegulf/pathway/india/">Sitting the NCLEX in India</a><a href="/nursegulf/forms/" aria-current="page">Official forms</a></span></nav>
<div class="pw">
<header class="pw-head">
<span class="pw-kicker">Official forms</span>
<h1>The paperwork, in the order it is asked for</h1>
<p class="pw-lede">These are the documents the Saudi and US regulators actually publish. Every one of them is held in <a href="/nursegulf/documents/">Documents</a>, with the day we last read it and the address it came from, so there is one place to get a form and one date behind it. This page is the order to do them in: each step names the documents it needs and sends you to them.</p>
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

<p class="pw-note-block">Files are re-checked every five hours with conditional requests, so an unchanged file costs almost nothing to verify. A file that changes at the publisher is removed from this page at once and stays down until the new version has survived a whole sweep; a publisher that merely refuses automated checks (403 or 429, which several government sites do to anything that is not a browser) never takes a file down, and the date shown is the last time we did read it. Nothing here replaces the publisher's own page.</p>

<p class="pw-note-block">The manifest behind this page is public and machine-readable: <a href="manifest.json">manifest.json</a> lists every document, the day we last read it, its hash and where the publisher keeps it, so anyone can build on the mirror or check it without scraping this page.</p>
</div>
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
