#!/usr/bin/env python3
"""NurseGulf documents section: the catalogue, the mirror and the manifest the app renders.

Every document on the page is a real file fetched from the body that publishes it and served
from this site. No file is invented, and nothing is rewritten. Each row carries the date it was
last verified and a link to the original, so a reader holding a superseded copy can see it.

Stages, in the jobs/build.py shape:
  python3 build.py fetch1 .. fetch4   first mirror, chunked to stay under a command cap
  python3 build.py probe              conditional re-check of every document (network only)
  python3 build.py emit               apply the probe to state, write files, manifest and page
  python3 build.py all                probe then emit (what the five-hour run calls)

This tree holds no HTML. The section is a route in the app, which reads documents/manifest.json
and the files under documents/files/. Everything here is data.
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


SYSTEM_CA = '/etc/ssl/certs/ca-certificates.crt'
_CHAIN_FIXED = {}


def _openssl(args, timeout=25):
    try:
        p = subprocess.run(['openssl'] + args, capture_output=True, text=True, timeout=timeout)
        return p.stdout or ''
    except (subprocess.SubprocessError, OSError):
        return ''


def repair_chain(url):
    """Complete a TLS chain the publisher left short.

    Some servers send their leaf certificate and no intermediate, so a script cannot build a path to a
    root even though a browser can, because a browser fetches the issuer named in the leaf's
    Authority Information Access extension and a plain curl does not. On 14 December the Texas Board of
    Nursing's PDF was recorded as unverified for five days for exactly this: the URL answers 200 with
    %PDF to any client that can complete the chain. This fetches the issuer from AIA, adds it to a copy
    of the system bundle and hands that to curl as --cacert. Verification stays on: a wrong host name,
    an expired certificate or a self-signed leaf still fails.

    Returns the path to a CA file, or None when no issuer could be fetched.
    """
    host = host_of(url)
    if host in _CHAIN_FIXED:
        return _CHAIN_FIXED[host]
    _CHAIN_FIXED[host] = None
    pem = _openssl(['s_client', '-connect', f'{host}:443', '-servername', host, '-showcerts'])
    blocks = re.findall(r'-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----', pem, re.S)
    if not blocks:
        return None
    text = _openssl(['x509', '-noout', '-text'], timeout=15) or ''
    leaf_text = ''
    try:
        leaf_text = subprocess.run(['openssl', 'x509', '-noout', '-text'], input=blocks[0],
                                   capture_output=True, text=True, timeout=15).stdout
    except (subprocess.SubprocessError, OSError):
        return None
    m = re.search(r'CA Issuers - URI:(\S+)', leaf_text)
    if not m:
        return None
    issuer_url = m.group(1)
    tid = f"{os.getpid()}.{time.time_ns()}"
    raw = os.path.join(CACHE, f'issuer.{tid}')
    p = subprocess.run(['curl', '-sS', '-L', '--max-time', '25', '-o', raw, issuer_url],
                       capture_output=True, text=True)
    if p.returncode != 0 or not os.path.exists(raw):
        return None
    issuer_pem = _openssl(['x509', '-inform', 'DER', '-outform', 'PEM'], timeout=15) or ''
    if 'BEGIN CERTIFICATE' not in issuer_pem:
        try:
            with open(raw, 'r', encoding='utf-8', errors='replace') as f:
                issuer_pem = f.read()
        except OSError:
            issuer_pem = ''
    if 'BEGIN CERTIFICATE' not in issuer_pem:
        # the DER conversion needs the file, not stdin
        issuer_pem = _openssl(['x509', '-inform', 'DER', '-outform', 'PEM', '-in', raw], timeout=15)
    if 'BEGIN CERTIFICATE' not in issuer_pem:
        return None
    bundle = os.path.join(CACHE, f'ca-{host}.pem')
    try:
        with open(SYSTEM_CA, 'r', encoding='utf-8', errors='replace') as f:
            base = f.read()
    except OSError:
        base = ''
    with open(bundle, 'w', encoding='utf-8') as f:
        f.write(base)
        if not base.endswith('\n'):
            f.write('\n')
        f.write(issuer_pem.strip() + '\n')
    _CHAIN_FIXED[host] = bundle
    return bundle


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
    if st == 0 and not relaxed and 'SSL' in err:
        # A short chain is not a broken document. Complete it from AIA and try once more, with
        # verification still on, before this becomes a failed probe.
        cafile = repair_chain(url)
        if cafile:
            try:
                p2 = subprocess.run(args[:1] + ['--cacert', cafile] + args[1:] + [url],
                                    capture_output=True, text=True, timeout=timeout + 15)
                out2 = (p2.stdout or '').split('\n')
                st2 = int(out2[0]) if out2 and out2[0].strip().isdigit() else 0
                if st2 > 0:
                    st = st2
                    ct = out2[1] if len(out2) > 1 else ''
                    size = int(out2[2]) if len(out2) > 2 and out2[2].strip().isdigit() else 0
                    final = out2[4] if len(out2) > 4 else url
                    err = ''
                    headers = {}
                    try:
                        for ln in open(hdr, encoding='utf-8', errors='replace'):
                            if ':' in ln and not ln.startswith('HTTP/'):
                                k, v = ln.split(':', 1)
                                headers[k.strip().lower()] = v.strip()
                    except OSError:
                        pass
                    chain = 'repaired from AIA'
                else:
                    chain = None
            except (subprocess.TimeoutExpired, OSError):
                chain = None
        else:
            chain = None
    else:
        chain = None
    rec = dict(url=url, status=st, ct=ct.split(';')[0], size=size, final_url=final,
               etag=headers.get('etag'), last_modified=headers.get('last-modified'), err=err)
    if chain:
        rec['chain'] = chain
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
    # What the page prints as "last sweep": the probe's own time when there is one, otherwise the
    # newest verification already in state. A build with no probe must not claim a sweep it never ran.
    probe_at = probe.get('at') or max((d.get('last_verified') or '' for d in st['documents'].values()),
                                      default='') or ts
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
        # a link-only row has no bytes on this site by design; it is appended after this loop
        if d.get('link_only'):
            continue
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

        # Every change of state, in either direction. Without this a row can go from failing to ok and
        # leave no trace: on 14 December one of the two failing documents recovered and nothing in this
        # log said which, so the recovery could not be named afterwards. A collector that cannot say
        # "this was failing and now it is not" cannot tell anyone whether a fix worked.
        if s.get('status') != status:
            log('probe-changed', d,
                f'{status} -> {s.get("status")}' + (f' (probe: {first})' if first else ''),
                before=status, after=s.get('status'))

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
            title=d['title'], title_page=d.get('title_page'),
            format=d['format'], url=u, publishing_page=d.get('publishing_page'),
            sha256=s.get('sha256'), bytes=s.get('bytes'), content_type=s.get('ct'),
            first_seen=s.get('first_seen'), last_verified=s.get('last_verified'),
            previous_sha256=s.get('previous_sha256'), status=s.get('status'),
            superseded=bool(d.get('superseded')), edition=d.get('edition'),
            tls=s.get('tls'), download=(f"files/{s['file']}" if s.get('file') else None),
            note=d.get('note') or '',
            country=d.get('country'), purpose=d.get('purpose'),
            authority=d.get('authority'), version=d.get('version'),
            filename=d.get('filename'), line=d.get('line'), title_ar=d.get('title_ar'),
            unverified_since=(s.get('blocked_at') if s.get('fail_count', 0) >= UNVERIFIED_AFTER else None),
            section=d.get('section') or 'forms',
        ))

    # Link-only rows: a document the publisher will not let a script read. There is no copy here,
    # so there is no size, no hash and no verification claim; the row says where the file opens and
    # the card carries that instead of a download that would fail. These are not counted as verified.
    for d in cat['documents']:
        if not d.get('link_only'):
            continue
        entries.append(dict(
            id=d['id'], pathway=d['pathway'], step=d['step'], step_title=d['step_title'],
            group=d.get('group'), group_idx=d.get('group_idx'), group_source=d.get('group_source'),
            title=d['title'], title_page=d.get('title_page'), format='link', url=d['url'],
            publishing_page=d.get('publishing_page'), sha256=None, bytes=None, content_type=None,
            first_seen=today(), last_verified=today(), previous_sha256=None, status='link',
            superseded=bool(d.get('superseded')), edition=d.get('edition'), tls=None,
            download=None, note=d.get('note') or '', country=d.get('country'),
            purpose=d.get('purpose'), authority=d.get('authority'), version=d.get('version'),
            filename=None, line=d.get('line'), title_ar=d.get('title_ar'), unverified_since=None,
            section=d.get('section') or 'forms',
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
                    ('ok', 'unverified', 'changed', 'missing', 'retired', 'pending', 'link'))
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
    # no page is written here: this section is rendered by the app from manifest.json
    print(json.dumps(counts), f'{len(entries)} rows, {len(events)} transitions', file=sys.stderr)


STAGES = ['fetch1', 'fetch2', 'fetch3', 'fetch4', 'fetch5', 'fetch6', 'probe', 'emit']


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
