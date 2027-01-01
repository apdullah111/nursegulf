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


def pdf_is_whole(data):
    """A PDF a reader can OPEN, which is not the same as a file that STARTS like one.

    THE WITNESS HAS TO BE AS SPECIFIC AS THE PROPERTY. Until 18 December this module called a file a PDF
    when its first four bytes were %PDF, and that is true of a file that was cut in half: truncation
    removes the tail and leaves the header. Zagazig's guide was stored at 801,934 bytes against the
    publisher's 1,106,843 - no cross-reference table, no trailer - served as application/pdf, and recorded
    status ok. A reader who clicked it got a viewer that could not open the file, behind a row that said
    verified.

    So: a whole PDF carries %%EOF and a startxref in its last 4 KB. A file that fails this is a FAILED
    FETCH, not a document, and the row must not say ok. Swept on 18 December: 64 stored PDFs, 63 whole,
    exactly one - this one - truncated, so the stricter test condemns nothing else in the library.
    """
    if data[:4] != b'%PDF':
        return False
    tail = data[-4096:]
    return b'%%EOF' in tail and b'startxref' in tail


def stored_copy_state(path):
    """What the file WE SERVE actually is, read from the file itself.

    A conditional 304 says the publisher's copy is unchanged; it says nothing about whether the
    copy we hold can be opened. Zagazig's guide was fetched short on 8 December (801,934 bytes of
    a 1,106,843-byte file), stored, and then held for two weeks by 304s: every sweep re-read the
    same broken bytes, and the row went on printing a fresh "Checked" date because the probe had
    reached the URL. The claim a reader acts on is about the file they download, so it is read
    from that file, not from the response that said nothing had changed.
    """
    if not path or not os.path.exists(path):
        return 'missing'
    try:
        size = os.path.getsize(path)
        with open(path, 'rb') as f:
            head = f.read(4)
            f.seek(max(0, size - 4096))
            tail = f.read()
    except OSError:
        return 'missing'
    if head != b'%PDF':
        return 'not-a-pdf'
    return 'whole' if (b'%%EOF' in tail and b'startxref' in tail) else 'truncated'


def sniff(data):
    if data[:4] == b'%PDF':
        # A header-only file is its own kind, not a pdf: every caller that asks "is this a pdf" then gets
        # the truthful answer, and the row is marked unverified rather than ok.
        return 'pdf' if pdf_is_whole(data) else 'pdf_truncated'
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


INTERSTITIAL_WORDING = (
    'verify you are a human', 'are you a robot', 'request blocked', 'access denied',
    'captcha', 'unusual traffic', 'checking your browser', 'enable javascript and cookies',
)


def blocked_note(rec):
    """What was actually seen, so a human can triage a blocked row without re-running the fetch.

    The word 'blocked' alone is untriageable: it cannot separate an interstitial from a PDF served
    with the wrong content-type from a redirect that landed on a landing page, and the next reader
    either ignores it or re-fetches blind. 17 December 2026: four official Prometric forms were
    quarantined as "file changed at the publisher" because any 200 was treated as a document - and
    this program, the one documents-recheck.yml actually runs, never had the fix that forms/build.py
    was given. This is the copy that decides what the served page shows.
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
        # UNLESS THE COPY WE HOLD CANNOT BE OPENED. A 304 is the one answer that never touches the
        # body, so a copy that was fetched short is held forever: Zagazig's guide stayed at
        # 801,934 of 1,106,843 bytes through every sweep and kept its "Checked" date. Reading the
        # stored file is the only witness for the thing the row claims. When it is not whole, the
        # kind says so, the emit refuses the date, and the etag goes so the next fetch is
        # unconditional and can actually heal it.
        stored = os.path.join(FILES, (prev.get('sha256') or '')[:16] + '.pdf') if prev.get('sha256') else None
        if prev.get('kind') == 'pdf' and stored_copy_state(stored) == 'truncated':
            rec['kind'] = 'pdf_truncated'
            rec['etag'] = None
            rec['last_modified'] = None
    else:
        rec['first'] = classify(rec)
        # A 200 IS NOT A DOCUMENT. classify() calls any status 200 'ok', and a publisher that serves
        # an HTML interstitial to an automated request makes the sha comparison below read a
        # different body as a new edition - which is how four official Prometric forms were
        # quarantined as "file changed at the publisher" on 17 December without having changed.
        # kind already says the body is not a PDF; this is the place that has to use it. 'blocked'
        # keeps the row's copy, writes an honest note, and stops the adoption count resetting on
        # every fetch.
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

def needs_bytes(rec):
    """Does this row need its bytes fetched, or does the tree already hold them?

    A recorded sha256 used to stand for "already mirrored". That is true right up until the bytes
    are moved out of the tree: a row quarantined as missing keeps its sha256, so the fetch stage
    never looked at it again, the probe then saw the publisher answer 200 with the same bytes, and
    emit logged the row as restored before failing its own assertion - because there was no file to
    restore. sa-scfhs-defer-withdraw is that row on 1 January 2027: 235,464 bytes on the publisher,
    a matching hash on record, and nothing served since it went missing.

    So the question is about bytes, not hashes. Fetched when there is no hash at all, or when the
    hash is on record and neither the served file nor a cached body exists for it. A retired row is
    never fetched: it is superseded on purpose and its bytes are not wanted.
    """
    sha = (rec or {}).get('sha256')
    if not sha:
        return True
    if (rec or {}).get('status') == 'retired':
        return False
    served = os.path.join(FILES, sha[:16] + '.pdf')
    bodies = [os.path.join(CACHE, 'bodies', sha + ext) for ext in ('.pdf', '.bin')]
    return not (os.path.exists(served) or any(os.path.exists(p) for p in bodies))


def restore_from_quarantine(sha, target):
    """Put the served copy back from quarantine when the bytes are the ones on record.

    Emit quarantines a row's file when the row stops being ok, and it is still there when the
    publisher starts answering again with the same bytes. Restoring is better than re-fetching: it
    is the same file, it needs no publisher, and the hash check makes it a fact rather than a hope.
    """
    cand = os.path.join(QUAR, (sha or '')[:16] + '.pdf')
    if not sha or not os.path.exists(cand):
        return False
    try:
        with open(cand, 'rb') as fh:
            if hashlib.sha256(fh.read()).hexdigest() != sha:
                return False
        os.makedirs(FILES, exist_ok=True)
        os.replace(cand, target)
    except OSError:
        return False
    return True

def stage_fetch(n):
    """First mirror: fetch a chunk of documents and store the bytes in the cache."""
    cat = load_json(CATALOG, {})
    st = load_json(STATE, {'documents': {}, 'pages': {}, 'version': 1})
    docs = cat['documents']
    chunk = docs[(n - 1) * CHUNK: n * CHUNK]
    if not chunk:
        print(f'fetch{n}: nothing in this chunk', file=sys.stderr)
        return
    fresh = [d for d in chunk if needs_bytes(st['documents'].get(d['url'], {}))]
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
        # 15 December, and /documents/ printed one of these values as its "last sweep" because the
        # bundle fell back to the newest of them: 65 of 67 rows were last mirrored on 8 December, and
        # the page dated itself from a single unmirrored row's retry that morning. Nothing may read
        # it as a probe, and nothing does any more.
        prev['last_mirror'] = now()
        prev['last_mirror_status'] = rec.get('status')
        if rec.get('status') == 200 and rec.get('sha256') and prev.get('sha256') \
                and prev['sha256'] != rec['sha256']:
            # The row carries bytes on record and the publisher now serves different ones. That is
            # the confirmation path's business, not this stage's: emit quarantines the served copy
            # and only adopts a new hash once two sweeps agree. This stage may now re-fetch a row it
            # used to skip (needs_bytes), so it must not turn that re-fetch into an adoption - the
            # body stays in the cache under its own hash and the record keeps the hash it had.
            pass
        elif rec.get('status') == 200 and rec.get('sha256'):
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
    """What the page prints as "last sweep", and which producer that value came from.

    Returns (probe_at, probe_source). The page may only date itself from a probe, and
    src/probe-sources.json is the one list of provenance values both readers trust - the bundle
    that bakes the served HTML (scripts/documents-bundle.mjs) and the fetcher that re-reads the
    manifest in the browser (src/documents.ts). So the manifest has to name its own producer, or a
    correct value is refused: until 15 December this file wrote no probe_source at all, every
    manifest it produced failed that rule, and /documents/ fell back to a snapshot baked at build
    time - printing 12:06 UTC beside a manifest that said 12:07:15.

      'probe'     a probe ran in this emit; this is the time it finished
      'verified'  no probe this emit; this is the newest verification already in state, which is
                  when the publisher was last read

    With neither, there is no probe evidence at all: the field is empty and no source is named.
    The emit's own clock used to fill it, which is how a build came to date a page from the moment
    it was built - on 13 December the manifest said 2026-12-09T13:03:58Z against a newest probe of
    2026-12-09T01:13:43Z. A build time is not a sweep.
    """
    at = (probe or {}).get('at')
    if at:
        return at, 'probe'
    newest = max(((v or {}).get('last_verified') or ''
                  for v in ((st or {}).get('documents') or {}).values()), default='')
    if newest:
        return newest, 'verified'
    return '', None


def stage_emit():
    """Apply the probe to state, write the files, the manifest and the page. No network."""
    cat = load_json(CATALOG, {})
    st = load_json(STATE, {'documents': {}, 'pages': {}, 'version': 1})
    # The mirror stamp is renamed, not merely re-documented: `last_probe` was written by the mirror
    # stage, so a state file that still carries that name is renamed in place here, where the state
    # file is written. A field named for a probe that holds a mirror attempt is exactly what let
    # /documents/ print one row's mirror retry as its last sweep on 15 December.
    for row in st['documents'].values():
        if 'last_probe' in row:
            row.setdefault('last_mirror', row.pop('last_probe'))
        if 'last_probe_status' in row:
            row.setdefault('last_mirror_status', row.pop('last_probe_status'))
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
    # What the page prints as "last sweep", and which producer wrote it. The two travel together:
    # a value with no provenance is one both readers must refuse, and a build with no probe must
    # not claim a sweep it never ran.
    probe_at, probe_source = sweep_stamp(probe, st)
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
        # a link-only row has no bytes on this site by design; it is appended after this loop.
        # The manifest marks some of them status 'link' with no link_only flag (us-tx-bon-cbc-fp,
        # us-uscis-g-1055), and those fell through this loop as if they were mirrored rows that had
        # failed to fetch, so they carried no date and no link-row card. Same row, same rule.
        if d.get('link_only') or d.get('status') == 'link':
            continue
        u = d['url']
        s = st['documents'].setdefault(u, {})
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
            # A ROW THAT IS OK MUST NOT CARRY THE MARKS OF A QUARANTINE. These two are written on
            # the "file changed at the publisher" path and nothing cleared them when the row came
            # back ok: on 17 December the four Prometric rows read status ok beside
            # changed_at 11:46:38Z and quarantined_file, so a check reading the state saw a
            # quarantine and a reader reading it saw a contradiction. documents/log.jsonl keeps the
            # history; the row keeps only what is true now.
            if first == 'ok':
                s.pop('changed_at', None)
                s.pop('quarantined_file', None)

        # A CHECK DATE IS AN INTEGRITY CLAIM, NOT A LIVENESS ONE. Read the file the reader gets
        # before any branch is allowed to stamp last_verified: a stored copy with no trailer and no
        # startxref is not a document, whatever the probe's status line says.
        if first == 'ok':
            _want = s.get('sha256')
            _tgt = os.path.join(FILES, (_want or '')[:16] + '.pdf') if _want else None
            if stored_copy_state(_tgt) == 'truncated':
                first = 'truncated'

        if first == 'truncated':
            if s.get('status') != 'unverified':
                log('unverified', d, 'the stored copy has no trailer and no startxref: a reader cannot open it')
            s['status'] = 'unverified'
            s['unverified_since'] = s.get('unverified_since') or ts
            s['unverified_reason'] = ('the stored copy is %s bytes with no trailer and no startxref - a reader cannot open it'
                                      % (s.get('bytes') or '?'))
            s['copy_truncated'] = True
            # drop BOTH validators: a conditional request with either one answers 304 and never
            # touches the body, which is how a short read survived every sweep since 8 December
            s.pop('etag', None)
            s.pop('last_modified', None)
        elif first == 'ok' and r.get('sha256'):
            s.pop('copy_truncated', None)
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
            # A TRUNCATED STORED PDF IS NOT A TRANSIENT BLOCK, AND A ROW THAT SAID ok MUST STOP SAYING IT.
            # This is the half that was still missing on 18 December: the check had learned to refuse a
            # header-only file as a document, and the row still read ok, because a fetch that returns the
            # SAME bytes takes the "matches the publisher again" branch - same sha, so "verified" - while
            # the bytes are a file with no trailer and no startxref that no reader can open. The status is
            # a claim about the file a reader gets, so it follows what the fetch said the file IS, not only
            # whether it changed. Narrow on purpose: only pdf_truncated, which is a fact about the stored
            # file rather than a guess about why a publisher blocked us.
            if r.get('kind') == 'pdf_truncated':
                if s.get('status') != 'unverified':
                    log('unverified', d, 'the stored copy is a header-only PDF: no trailer, no startxref, so a reader cannot open it')
                s['status'] = 'unverified'
                s['unverified_since'] = s.get('unverified_since') or ts
                s['unverified_reason'] = ('the stored copy is %s bytes with no trailer or startxref - a reader cannot open it, and the publisher still serves the same bytes'
                                          % (r.get('size') or s.get('bytes') or '?'))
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
        # A copy the publisher now confirms, held in quarantine, comes back rather than failing the
        # build for a file we still have. Only for a row this emit is calling ok: a row still
        # quarantined stays quarantined, and the guard below still refuses an ok row with no file.
        if want and target and not os.path.exists(target) and s.get('status') == 'ok':
            restore_from_quarantine(want, target)
        s['file'] = os.path.basename(target) if (target and os.path.exists(target)) else None
        if (s['status'] in ('changed', 'missing', 'retired') or s.get('copy_truncated')) and s['file']:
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
        if not (d.get('link_only') or d.get('status') == 'link'):
            continue
        # A link row is checked by the same probe as every other row; it simply has no copy here.
        # last_verified follows the probe that produced the result, exactly as it does for a
        # mirrored row: the probe's own timestamp when this sweep reached the file (a 304 is a
        # check - the publisher confirmed the file is unchanged), the previous date when it did
        # not, and nothing when there is no previous date. today() was wrong in both directions:
        # it re-dated every link row on a bare emit with no probe behind it, and it stamped a date
        # on a row whose fetch had just failed. On 17 December the probe recorded ok for eight of
        # the nine and neterr for us-tx-bon-cbc-fp, and all nine printed 17 Dec.
        lr = (probe.get('documents') or {}).get(d['url']) or {}
        ls = st['documents'].setdefault(d['url'], {})
        if lr.get('first') == 'ok':
            # A link row's date comes from STATE, which the probe maintains - never from the
            # manifest's own previous value. State is the record of the last time a probe actually
            # reached this file, which is exactly what "Checked" claims. Reading the emitted
            # manifest back as input is how the 01:27 defect came round a second time: this sweep
            # did not reach us-tx-bon-cbc-fp, so it carries no date at all, and it gains one the
            # first time a probe reaches it. Mirrored rows have always worked this way.
            ls['last_verified'] = vts
        ls.setdefault('first_seen', today())
        link_verified = ls.get('last_verified')
        entries.append(dict(
            id=d['id'], pathway=d['pathway'], step=d['step'], step_title=d['step_title'],
            group=d.get('group'), group_idx=d.get('group_idx'), group_source=d.get('group_source'),
            title=d['title'], title_page=d.get('title_page'), format='link', url=d['url'],
            publishing_page=d.get('publishing_page'), sha256=None, bytes=None, content_type=None,
            first_seen=ls['first_seen'], last_verified=link_verified, previous_sha256=None, status='link',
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

    # A row may only carry this sweep's stamp if this sweep actually reached it. This is the check
    # that would have caught the link rows printing today() whatever the probe had said.
    #
    # Compare the whole timestamp, never the day. A row verified earlier today and unreachable in a
    # later sweep keeps that earlier stamp legitimately, and a day-level test fails the build for it
    # on a completely ordinary run - which is what this assertion did on 17 December at 06:29Z.
    def _stamp(v):
        try:
            return datetime.datetime.fromisoformat(str(v).replace('Z', '+00:00'))
        except (TypeError, ValueError):
            return None

    for e in entries:
        lv = _stamp(e.get('last_verified'))
        if lv is not None and lv == _stamp(vts):
            r = (probe.get('documents') or {}).get(e['url']) or {}
            if r.get('first') != 'ok':
                raise SystemExit(
                    "documents/build.py: %s carries this sweep's stamp (%s) but the probe did not "
                    "reach it (%r, status %r)" % (e['id'], e['last_verified'], r.get('first'),
                                                   r.get('status')))

    # assertions before anything is written
    ids = [e['id'] for e in entries]
    if len(ids) != len(set(ids)):
        raise SystemExit('duplicate document ids in the manifest')
    bad = [e['id'] for e in entries if e['status'] in ('ok',) and not e['download']]
    if bad:
        raise SystemExit(f'{len(bad)} rows are ok but have no file: {bad[:5]}')
    # A link row the probe has never reached has no date to carry, and that absence is the fact.
    # Refusing to build left the page stale instead of honest: on 17 December this guard stopped
    # every emit because us-tx-bon-cbc-fp had twenty-two probe failures and a null first_seen, so
    # the false date it was meant to catch stayed live. The rule is narrowed, not removed - a link
    # row the probe DID reach must still carry its date, and a mirrored row with no date is still a
    # build failure, because those bytes were fetched and a missing date there means something
    # went wrong rather than something was never known.
    def _meta_ok(e):
        # A row with bytes on this site was fetched, so a missing date there means something went
        # wrong: strict, unchanged. A row we never fetched can honestly claim only the date the
        # probe produced for it - none at all when the probe has no result (us-tx-bon-cbc-fp has
        # twenty-two failures), and its check date when the probe did reach it (us-uscis-g-1055
        # answered 304). first_seen is not claimable for a file we never fetched, so it is not
        # required here; inventing one would be the same lie in a different column.
        if e.get('download'):
            return bool(e['first_seen'] and e['last_verified'])
        r = (probe.get('documents') or {}).get(e['url']) or {}
        if r.get('first') != 'ok':
            return True
        return bool(e['last_verified'])
    missing_meta = [e['id'] for e in entries if not _meta_ok(e)]
    if missing_meta:
        raise SystemExit(f'{len(missing_meta)} rows have no first_seen/last_verified: '
                         + ', '.join(missing_meta[:5]))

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
        # Which producer wrote probe_at, in the vocabulary src/probe-sources.json accepts. None when
        # the field is empty: there is no probe behind it, and the page says nothing about a sweep.
        probe_source=probe_source,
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
