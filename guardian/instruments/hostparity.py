#!/usr/bin/env python3
"""hostparity.py - do the two hosts serve the same product?

Two builds of the same source must not differ in these. Each one is read from the host's own served
bytes, never from a note and never from a local ref:

  item totals and case totals   /bank/index.json  totals
  entry chunk                   /                assets/index-*.js, raw name printed, compared on a
                                                 normalised form: base path stripped and asset hash
                                                 suffixes removed, because github.io serves under
                                                 /nursegulf/ and every chunk hash cascades from it.
                                                 Both bundles are byte-identical after that
                                                 normalisation (verified 14 Dec 12:41, 484,197 B).
  built_at                      /cv/sets.json    informational on github.io (a content clock there)
  sitemap URL count             /sitemap.xml
  own-origin document links     /documents/      cards whose PDF is served by us
  own-origin sample, by request  ten own-origin PDFs, fetched from BOTH hosts and compared on
                                                 status code, rotating so every file is covered
                                                 over time. A count read from the manifest is a
                                                 claim about the manifest: on 14 Dec the counts
                                                 agreed at 58 while six of those files answered
                                                 404 on github.io and 200 on pages.dev. The six are
                                                 probed plain AND cache-busted, because a plain 200
                                                 with a busted 404 is an edge copy of a path the
                                                 origin has dropped (nothing to do but wait), while
                                                 a plain 200 with a busted 200 means the origin
                                                 still serves it (a fix, not a wait).

On 14 Dec 2026 pages.dev served 3,293 items on index-Cx5cWwci.js while github.io served 3,297 on
index-fAn2b1CY.js, and pages.dev served 64 own-origin PDFs where github.io served none. Both hosts
answered 200 and nothing was watching whether they agreed. That is what this checks.

TWO HOSTS AGREEING IS NOT CORROBORATION. Comparing pages.dev with github.io says the two are serving
the same thing; it cannot say whether the thing they serve is true. The only independent record that a
collector ran is state/liveness/<job>.recheck.json on main, so each served sweep stamp is also checked
against it: a stamp naming a sweep the liveness record does not show is a failure, and a repo that
cannot be read is a failure for that check rather than a quiet pass. That sentence belongs in the
instrument, not only in a report about the instrument.

Exit: 0 every comparable field agrees; 1 a field differs; 3 NOT-RUN (429/503, or a fetch failed).
Rate discipline: three workers, spacing, and a throttle is NOT-RUN rather than a finding.
"""
import calendar, datetime, hashlib, json, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

HOSTS = [('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf')]
UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
      '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
SPACING = 0.12

# The staleness bound for a served sweep stamp, measured against the clock rather than against the
# other host. On 16 December 2026 this instrument exited 1 because /documents/ read "06:45 UTC" on
# pages.dev and "01:36 UTC" on github.io - two hosts one generation apart, which is the accepted shape
# of a two-phase publisher and not a fault. A check that goes red every time a sweep lands before the
# next github.io build is red by design, and red by design is a defect in the check. So the rule
# changed instead of the tolerance:
#   * each host's stamp is aged against the clock; past the bound it fails, naming its own age
#   * two hosts one generation apart, both inside the bound, are LAG with both ages, exit 0
#   * a page behind its liveness record is LAG, exit 4, only when no publish has landed since the
#     record was written; the same lag after a publish is a failure, exit 1, because then the publish
#     did not carry the file
#   * identical content is asserted only when both hosts name the same generation, and different
#     content at the same generation still fails immediately
# The bound is the deploy agent's, not a second number invented here: check-feeds-agree uses 360
# minutes - one refresh cadence (300) plus the hour a dispatch can take. Same constant, same meaning,
# so the two checkers cannot drift into disagreeing about how stale is too stale.
# The freshness bound, not a page promise: the served /documents/ HTML carries no cadence sentence
# (checked 16 Dec 2026 - zero hits for 360, hour, cadence, stale). It is the deploy lane's number.
STAMP_BOUND_MIN = int(os.environ.get('HOSTPARITY_STAMP_BOUND', '360'))
# How far AHEAD of the record a page may be before it stops being bookkeeping lag. The record's
# last_success is the collector run's own created_at and its commit can still be in flight when this
# reads it, so a page minutes ahead is the instrument being early (19 December 2026, 23:32Z: the stamp
# had not reached origin/main and two minutes later it had). A page ahead by more than the cadence is
# a page naming a sweep the record will never carry, which is the fabrication this check exists for.
AHEAD_BOUND_MIN = int(os.environ.get('HOSTPARITY_AHEAD_BOUND', '300'))

# A page behind its liveness record is a real disagreement between the page's own claim and the
# record, and it is also the normal state of the site for the minutes between a collector run and the
# next publish. Those are not the same thing and must not print the same word (main, 24 Dec 2026):
#
#   LAG   the page is behind the record and NO publish has landed since the record was written. The
#         page is honestly describing the last build rather than lying about the last sweep. Own exit
#         code 4, the minutes named, informational.
#   FAIL  the page is behind the record and a publish HAS landed since it was written. Then the
#         publish failed to carry the file, which is the defect this check exists for. Exit 1.
#
# The distinction is the whole value: this fires several times a day for the benign reason, and a gate
# that fires routinely for a benign reason is one people learn to read past - the same failure as a
# gate that stopped firing. A lag that survives a publish must not inherit the word LAG.
LAG = 'lag'


def _iso_minutes(s):
    """An ISO timestamp with or without an offset, as UTC epoch minutes; None if it is not one."""
    t = (s or '').strip()
    if not t:
        return None
    t = t.replace('Z', '+00:00')
    try:
        d = datetime.datetime.fromisoformat(t)
    except ValueError:
        try:
            return calendar.timegm(time.strptime(t[:19], '%Y-%m-%dT%H:%M:%S')) // 60
        except Exception:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=datetime.timezone.utc)
    return int(d.timestamp()) // 60


def publish_since(base, record_written):
    """(landed, detail): did this host publish after the record was written?

    The host's own deploy-source.json carries written_at for the publish that put the tree there, so
    it answers the question from served bytes rather than from a branch. Unreadable or unparseable is
    NOT 'no publish' - it is unknown, and unknown keeps the red, because a lag this cannot classify
    must not inherit the word LAG.
    """
    try:
        status, body = get(base + '/deploy-source.json?cb=%d' % int(time.time()))
    except Exception as e:
        return None, 'deploy-source.json unreadable (%s)' % str(e)[:80]
    if status != 200:
        return None, 'deploy-source.json answered %s' % status
    try:
        d = json.loads(body)
    except Exception as e:
        return None, 'deploy-source.json is not JSON (%s)' % str(e)[:80]
    w = d.get('written_at')
    wm, rm = _iso_minutes(w), _iso_minutes(record_written)
    if wm is None or rm is None:
        return None, ('publish stamp %r against record written_at %r - not comparable' % (w, record_written))
    if wm > rm:
        return True, 'published %s, record written %s' % (w, record_written)
    return False, 'last publish %s, record written %s' % (w, record_written)


def behind_verdict(minutes, publish):
    """(verdict, why) for a page behind its record, given publish_since()'s answer."""
    landed, detail = publish
    if landed is True:
        return 'fail', ('page behind the record by %d minutes and a publish has landed since the record '
                        'was written (%s): the publish did not carry it' % (minutes, detail))
    if landed is None:
        return 'fail', ('page behind the record by %d minutes and the publish stamp could not be read '
                        '(%s), so this lag cannot be called a LAG' % (minutes, detail))
    return LAG, ('page behind the record by %d minutes, no publish since the record was written (%s): '
                 'the page is describing the last build, not the last sweep' % (minutes, detail))

STAMP_KEYS = (('documents_stamp', '/documents/'), ('forms_stamp', '/forms/'))
LIVENESS = {'documents_stamp': 'documents-recheck', 'forms_stamp': 'forms-recheck'}
REPO = next((c for c in ('/tmp/ngrepo', '/tmp/guardian')
             if os.path.isdir(os.path.join(c, '.git'))), None)


def refresh_main():
    """Fetch origin/main before the record is read a SECOND time.

    The record this check reads is a ref in a local clone, and a local ref is a copy of the truth that
    moves without telling anyone: on 19 December 2026 the instrument exited 1 at 19:58:08Z because the
    pages named a 19:54 sweep while the record it held was the 19:28 one, and a read 25 seconds later
    showed the 19:53:30 sweep already on main. The pages were right and the clone was behind. So the
    second read is preceded by a fetch, and a fetch that fails is reported rather than re-reading the
    same stale ref and calling the result a second opinion.
    """
    if not REPO:
        return 'no repo to fetch'
    import subprocess
    r = subprocess.run(['git', '-C', REPO, 'fetch', '-q', 'origin', 'main'],
                       capture_output=True, text=True, timeout=60)
    if r.returncode == 0:
        return ''
    return (r.stderr or 'fetch failed').strip().splitlines()[-1] if (r.stderr or '').strip() else 'fetch failed'


def liveness(job):
    """(last_success, written_at) from main's own liveness record for that collector."""
    if not REPO:
        return None, 'no repo to read state/liveness from'
    import subprocess
    raw = subprocess.run(['git', '-C', REPO, 'show',
                          'origin/main:state/liveness/%s.recheck.json' % job],
                         capture_output=True, text=True, timeout=30).stdout
    if not raw:
        return None, 'state/liveness/%s.recheck.json unreadable from origin/main' % job
    try:
        d = json.loads(raw)
    except ValueError:
        return None, 'state/liveness/%s.recheck.json is not JSON' % job
    return d.get('last_success'), d.get('written_at')


def _record_minutes(last_success):
    try:
        return calendar.timegm(time.strptime(last_success[:19], '%Y-%m-%dT%H:%M:%S')) // 60
    except Exception:
        return None


def stamp_against_record(stamp, read_record, tolerance_min=2):
    """(ok, line). Judge a served sweep stamp against main's liveness record, re-reading once.

    THE RACE THIS EXISTS FOR. The page's stamp and the record are read at different moments, and the
    record comes out of a local clone whose origin/main can be behind main. On 19 December 2026 this
    check failed at 19:58:08Z on both hosts because the pages named the 19:54 sweep and the record it
    held was the 19:28 one; the 19:53:30 run was already on main and a read 25 seconds later carried
    it. The pages were right and the check was wrong. Twice that day.

    So the rule is not "one read, then judge":
      * the page agrees with the record -> ok;
      * the page is BEHIND the record -> a real lag, and it fails naming the gap in minutes;
      * the page names a sweep the record does not carry -> the record is the side that may be stale,
        so it is re-read once (after a fetch) and judged on that. Agreed on the re-read is a PASS that
        says so.
    A page still ahead after the re-read is NOT a failure, because a page fresher than our bookkeeping
    is the instrument being early and not the site being wrong: the page's stamp is written by the
    collector's own run and the record's last_success is that same run's created_at, so the record's
    commit can still be in flight when this reads it. On 19 December 2026 at 23:32Z the stamp had not
    reached origin/main and two minutes later it had. That case is reported in words and does not fail.
    The guard that keeps this check able to fail: a page ahead by more than the cadence (300 minutes)
    is no longer plausible bookkeeping lag - it is a page naming a sweep the record will never carry,
    which is the fabrication this check exists to catch - and it fails, naming both.
    A re-read that cannot happen is not agreement, and it is not a disagreement either: with no repo
    or an unreadable record this returns None, the row prints n/a, the run exits 3 and the verdict line
    names what it could not read.
    """
    sm = stamp_minutes(stamp)
    if sm is None:
        return None, 'no sweep stamp on the page to check against the record'
    last, written = read_record()
    t = _record_minutes(last) if last else None
    if t is None:
        # NOT-RUN, NOT A DISAGREEMENT. "I could not read the record" and "the page disagrees with the
        # record" are two different facts, and until 26 December 2026 this returned False for both, so
        # a box with no clone printed the same exit 1 and the same sentence as a real finding. A gate
        # that is red for a reason unrelated to its subject is one everyone learns to read past, and
        # then the day it is red for real nobody looks. None means the check has no verdict here.
        return None, 'cannot read the liveness record to check it against (%s)' % (written or 'absent')
    d = sm - t
    if abs(d) <= tolerance_min:
        return True, 'agrees with the liveness record (%s)' % last
    if d < 0:
        return False, ('page behind the record by %d minutes: page %r, record last_success %s'
                       % (-d, (stamp or '').strip(), last))
    last2, written2 = read_record(refetch=True)
    t2 = _record_minutes(last2) if last2 else None
    if t2 is None:
        return False, ('page names a sweep the record does not carry and the re-read failed (%s); '
                       'first read %s, page %r' % (written2 or 'absent', last, (stamp or '').strip()))
    d2 = sm - t2
    if abs(d2) <= tolerance_min:
        return True, ('page newer than record - re-read and agreed (record was %s, now %s)' % (last, last2))
    if d2 < 0:
        return False, ('page behind the record by %d minutes after a re-read: page %r, record '
                       'last_success %s (first read %s)' % (-d2, (stamp or '').strip(), last2, last))
    if d2 <= AHEAD_BOUND_MIN:
        return None, ('record not yet carrying the sweep the page names (page +%d min ahead, first read '
                      '%s, re-read %s) - the instrument is early, not the site wrong'
                      % (d2, last, last2))
    return False, ('page names a sweep the record does not carry and is %d minutes ahead even after a '
                   're-read, past the %d-minute bound: page %r, record last_success %s (first read %s)'
                   % (d2, AHEAD_BOUND_MIN, (stamp or '').strip(), last2, last))
MONTHS = {m: i + 1 for i, m in enumerate(
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])}

# --age-test HOST=MINUTES ages one host's stamp by that many minutes on a live read, so the FAIL path
# can be proved against real served bytes instead of only in the self-test.
AGE_TEST = {}


def now_minutes():
    """The clock the ages are measured against. HOSTPARITY_NOW (epoch minutes) exists so the
    self-test and an aged run are deterministic; a normal run uses the real clock."""
    v = os.environ.get('HOSTPARITY_NOW')
    return int(v) if v else int(time.time()) // 60


def stamp_minutes(stamp):
    """A served 'last sweep 16 Dec 2026, 06:45 UTC' as a UTC epoch minute, or None if it is not that
    shape. The page prints whole minutes, so an age carries up to a minute of rounding."""
    m = re.search(r'(\d{1,2}) (\w{3}) (\d{4}), (\d{2}):(\d{2}) UTC', stamp or '')
    if not m or m.group(2) not in MONTHS:
        return None
    y, mo, d = int(m.group(3)), MONTHS[m.group(2)], int(m.group(1))
    return calendar.timegm((y, mo, d, int(m.group(4)), int(m.group(5)), 0, 0, 0, 0)) // 60


def stamp_age(stamp, now_min, shift=0):
    t = stamp_minutes(stamp)
    return None if t is None else (now_min - t) + shift

def get(url):
    time.sleep(SPACING)
    try:
        r = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(r, timeout=40) as x:
            return x.status, x.read().decode('utf-8', 'replace')
    except Exception as e:
        return getattr(e, 'code', None) or 0, ''

HASH = re.compile(rb'([A-Za-z0-9_./-]*?)-[A-Za-z0-9_-]{8}\.(js|css)\b')
# Every asset the entry names, with its hash suffix KEPT. On 16 Dec 2026 the entry line read "same"
# while the two hosts served different exam code: pages.dev named SnleExam-BOErJ-UB.js (26,295 B) and
# github.io named SnleExam-CVVHB2Nm.js (26,565 B). The hash suffix is exactly where that difference
# lives, and HASH below strips it, so the comparison had nothing left to fail on. This set is compared
# as served, names and hashes intact; only the base path is removed, because that is a deployment
# detail rather than content.
ASSET = re.compile(rb'assets/([A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:js|css))')
STEM = re.compile(r'-[A-Za-z0-9_-]{8}\.(js|css)$')

def fetch_bytes(url):
    r = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
    with urllib.request.urlopen(r, timeout=45) as x:
        return x.read()

def asset_map(base, entry, body):
    """{stem: normalised sha256} for every asset the entry names, so the comparison is of CONTENT.

    The names themselves cannot be compared across hosts. Each host builds the same source under a
    different base path, every chunk that references another chunk carries its hashed name, and the
    hashes cascade from the entry, so identical code arrives under different filenames on the two
    hosts. That is the whole reason the entry comparison normalises them, and it is why a raw name
    comparison would be permanently red - measured 16 Dec 2026: 24 of 34 names differ between two
    hosts serving the same source.

    What is comparable is the stem plus the content behind it. The stem is stable (SnleExam.js on
    both hosts), and the hash below is of the file's bytes with the base path stripped and hashed
    names masked, so the same code hashes the same on both hosts and a 270-byte change does not.
    """
    names = sorted({m.decode() for m in ASSET.findall(body.replace(b'/nursegulf/', b'/'))})
    out = {}
    for n in names:
        if n == entry:
            continue
        try:
            b = fetch_bytes(base + '/assets/' + n)
        except Exception:
            return None, names
        norm = HASH.sub(rb'\1.\2', b.replace(b'/nursegulf/', b'/'))
        # The SIZE is of the normalised bytes, not the raw file. Eight chunks on 16 Dec 2026 differed
        # from their twin by exactly 10 bytes, which is the /nursegulf base path appearing once as a
        # string literal in each; measuring raw bytes would have failed the run on the deployment's
        # own path and hidden the 270-byte exam difference inside that noise.
        out[STEM.sub(r'\1', n)] = (len(norm), hashlib.sha256(norm).hexdigest()[:16])
    return out, names

def bundle(base, entry):
    """Entry bytes, its normalised size and hash, and the asset names it references as served.

    Normalisation removes the two things that differ between the hosts for the same source: the
    /nursegulf/ base path, and the chunk hash suffixes that cascade from it. Anything left is a real
    difference. The returned asset set is NOT normalised: it is the per-host answer to "which files
    does this entry load", which is the question the normalised hash cannot answer."""
    try:
        r = urllib.request.Request(base + '/assets/' + entry, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(r, timeout=45) as x:
            d = x.read()
    except Exception:
        return None, None, None, None
    assets, names = asset_map(base, entry, d)
    # SIZES are the failing signal, not content hashes. A changed chunk changes length, while the
    # minifier's choice of local identifier names does not: measured 16 Dec 2026, the same source
    # built for the two hosts differs inside Documents.js and Scholarships.js only by single-letter
    # identifiers (u against h, le against ae) at identical length. A content hash would be red
    # forever on that. The 26,295 against 26,565 exam difference is exactly a size, so a size catches
    # the case this instrument was written for.
    #
    # DO NOT "IMPROVE" THIS TO A CONTENT HASH. It has already been tried twice in one afternoon: raw
    # size fails on the base path (eight false alarms on 16 Dec), content hash fails on the minifier's
    # identifier assignment, which is not reproducible between two builds of the same source (two
    # false alarms). Either one produces a check nobody can satisfy, and a check nobody can satisfy is
    # one everybody learns to ignore.
    #
    # WHAT THIS CANNOT SEE: a content change that preserves length. This field answers "are the two
    # hosts serving the same build", not "is the content byte-identical". That is why the equal-size
    # hash class below is PRINTED on every run instead of masked: a third chunk joining Documents and
    # Scholarships shows up by name on the line, even though it does not fail the run.
    sizes = sorted('%s:%d' % (k, v[0]) for k, v in (assets or {}).items()) if assets is not None else None
    hashes = sorted('%s:%s' % (k, v[1]) for k, v in (assets or {}).items()) if assets is not None else None
    norm = HASH.sub(rb'\1.\2', d.replace(b'/nursegulf/', b'/'))
    # The documents probe timestamp is embedded in the bundle and differs whenever the two hosts'
    # probes ran at different minutes. Leaving it in makes the entry line red on the expected case
    # every time - measured 14 Dec: two bundles identical at 484,056 bytes differing only in
    # probe_at 11:40:20 against 11:22:06. Normalise the timestamp, keep everything else.
    norm = re.sub(rb'probe_at:"[^"]*"', b'probe_at:"X"', norm)
    # Same class, one layer in: every document row carries last_verified, stamped when that host's
    # probe ran. Measured 14 Dec: 11:41:08 on pages.dev against 11:22:54 on github.io, 4 bytes each,
    # twice per row. Mask it here; the documents divergence has its own fields (own_origin_cards,
    # link_only_cards) so masking the timestamp hides nothing a reader needs.
    norm = re.sub(rb'last_verified:"[^"]*"', b'last_verified:"X"', norm)
    return len(d), len(norm), hashlib.sha256(norm).hexdigest(), (sizes, hashes)
def probe(host):
    name, base = host
    out = {'host': name, 'base': base, 'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    st, root = get(base + '/')
    out['root_status'] = st
    m = re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)', root)
    out['entry'] = m.group(1) if m else None
    if out['entry']:
        raw_bytes, norm_bytes, norm_sha, assets = bundle(base, out['entry'])
        out['entry_bytes'] = raw_bytes
        out['entry_norm_bytes'] = norm_bytes
        out['entry_norm_sha'] = norm_sha
        out['entry_assets'], out['entry_asset_hashes'] = assets if assets else (None, None)
    st, bank = get(base + '/bank/index.json')
    out['bank_status'] = st
    try:
        b = json.loads(bank)
        out['totals'] = b.get('totals')
        out['items'] = sum(v for k, v in (b.get('totals') or {}).items() if k in ('gulf', 'nclex'))
        out['cases'] = sum(v for k, v in (b.get('totals') or {}).items() if k.endswith('_cases'))
    except Exception:
        out['totals'] = None; out['items'] = None; out['cases'] = None
    st, sets = get(base + '/cv/sets.json')
    out['sets_status'] = st
    try:
        out['built_at'] = (json.loads(sets) or {}).get('built_at')
    except Exception:
        out['built_at'] = None
    st, sm = get(base + '/sitemap.xml')
    out['sitemap_status'] = st
    out['sitemap_urls'] = len(re.findall(r'<loc>', sm)) if st == 200 else None
    base_path = urllib.parse.urlparse(base).path.rstrip('/')
    host_netloc = urllib.parse.urlparse(base).netloc
    st, docs = get(base + '/documents/')
    out['documents_status'] = st
    if st == 200:
        arts = re.findall(r'(?s)<article class="doc-card".*?</article>', docs)
        out['doc_cards'] = len(arts)
        # Resolve every link against the host being measured before classifying it. A copy served
        # from our own origin is own-origin whatever prefix it carries: on github.io the same file
        # lives at /nursegulf/documents/files/..., and a root-relative-only test called that external
        # and reported 0 own-origin for a host that was serving copies. Main spotted this on 14 Dec.
        own = ext = 0
        own_cards = ext_only_cards = 0
        own_paths = []
        for a in arts:
            card_own = card_ext = 0
            for href in re.findall(r'href="([^"]+\.pdf)"', a):
                u = urllib.parse.urlparse(urllib.parse.urljoin(base + '/documents/', href))
                if u.netloc == host_netloc and u.path.startswith(base_path + '/documents/files/'):
                    own += 1; card_own += 1
                    own_paths.append(u.path[len(base_path):])
                else:
                    ext += 1; card_ext += 1
            if card_own:
                own_cards += 1
            elif card_ext:
                ext_only_cards += 1
        out['own_origin_pdfs'] = own
        out['external_pdf_links'] = ext
        out['own_origin_cards'] = own_cards
        out['link_only_cards'] = ext_only_cards
        out['own_paths'] = sorted(set(own_paths))
        m = re.search(r'last sweep [^<]{0,40}', docs)
        out['documents_stamp'] = m.group(0).strip() if m else ''
        out['documents_cadence'] = docs.count('five hours')
    else:
        out['doc_cards'] = out['own_origin_pdfs'] = out['external_pdf_links'] = None
        out['own_paths'] = []
        out['documents_stamp'] = out['documents_cadence'] = None
    # The stamp the two pages print. Same class as the document counts and a different kind of claim: on
    # 15 December the hosts served different /documents/ stamps - 22:52 UTC against 06:38 UTC - while this
    # check passed, because it compared how many cards each page carried and not the stamp. The page's own
    # sentence is "the stamp above names the newest completed sweep to the minute" - a description of the
    # field, not a cadence claim, so the stamp is compared as served and no bound is read into it here. A check whose name is wider than what it
    # measures hides exactly this, so the sentence is compared as served, not as intended.
    st, forms = get(base + '/forms/')
    out['forms_status'] = st
    if st == 200:
        m = re.search(r'last sweep [^<]{0,40}', forms)
        out['forms_stamp'] = m.group(0).strip() if m else ''
        out['forms_cadence'] = forms.count('five hours')
    else:
        out['forms_stamp'] = out['forms_cadence'] = None
    return out

def head_status(base, path):
    """Ask one host for one file. HEAD first because a PDF is not worth downloading to learn whether
    it exists; a ranged GET when the host will not answer HEAD. 429/503 come back as themselves so
    the caller can call NOT-RUN rather than a divergence - our request rate is not a host property."""
    time.sleep(SPACING)
    url = base + path
    for hdrs in ({'User-Agent': UA, 'Accept': '*/*'},
                 {'User-Agent': UA, 'Accept': '*/*', 'Range': 'bytes=0-0'}):
        try:
            r = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(r, timeout=30) as x:
                return x.status
        except urllib.error.HTTPError as e:
            if e.code in (405, 501) and 'Range' not in hdrs:
                continue
            return e.code
        except Exception:
            return 0
    return 0


SAMPLE_N = 10
# Files whose deletion is the point of a check must not be left to rotation. These six were taken off
# /documents/ in swap B on 14 Dec: they are absent from both hosts' own-origin lists BY DESIGN, so a
# sample drawn only from the surviving set cannot see them and reports a clean bill for the files
# nobody was worried about. Measured 14 Dec 16:15: pages.dev served all six as application/pdf with
# %PDF first bytes while github.io answered 404 - the exposure sat in the population the rotating
# sample had excluded. Fixed members are probed every cycle; the rest of the slots rotate.
DELETED = ['/documents/files/12ce10203ac1ea54.pdf', '/documents/files/4f0cffe13bbad935.pdf',
           '/documents/files/d48dbff8835acd99.pdf', '/documents/files/c5764258a05be3bc.pdf',
           '/documents/files/b555b210ba025727.pdf', '/documents/files/7e389fd3d3d89954.pdf']
ROTATION = os.environ.get('HOSTPARITY_ROTATION', '/tmp/hostparity-rotation.json')

def sample_documents(res):
    """Probe a rotating sample of own-origin documents on BOTH hosts and compare the answers.

    A count of own-origin PDFs is read from each host's /documents/ manifest. Two manifests that
    agree say nothing about whether the files are there: on 14 Dec both hosts counted 58 while six
    of those PDFs answered 404 on github.io and 200 on pages.dev. Only a request to the host answers
    'does this host serve this file'. The sample rotates on a counter rather than on the clock so
    that ten per cycle walks the whole set instead of hammering the same ten, and the failure mode
    being watched for is all-or-nothing, which ten catches."""
    paths = sorted(set(res[0].get('own_paths') or []) | set(res[1].get('own_paths') or []))
    if not paths and not DELETED:
        return None
    fixed = list(DELETED)
    try:
        rot = int(json.load(open(ROTATION)).get('n', 0))
    except Exception:
        rot = 0
    slots = max(0, SAMPLE_N - len(fixed))
    n = min(slots, len(paths)) if paths else 0
    start = rot % len(paths) if paths else 0
    pick = fixed + [paths[(start + i) % len(paths)] for i in range(n)] if paths else fixed
    try:
        json.dump({'n': rot + max(1, n)}, open(ROTATION, 'w'))
    except Exception:
        pass
    pairs = []
    for p in pick:
        if p in fixed:
            # Four codes for a deleted path: which host, and whether the answer survives a cache
            # buster. The two forms are different findings - see the docstring.
            cb = '?cb=%d' % int(time.time())
            codes = [head_status(base, p) for _, base in HOSTS] + \
                    [head_status(base, p + cb) for _, base in HOSTS]
            pairs.append((p, codes[0], codes[1], codes[2], codes[3]))
        else:
            sts = [head_status(base, p) for _, base in HOSTS]
            pairs.append((p, sts[0], sts[1], None, None))
    return {'offset': start, 'picked': len(pick), 'of': len(paths), 'fixed': len(fixed), 'pairs': pairs}


def deleted_state(codes):
    """What a deleted path's four codes mean. ORIGIN is ours to fix; EDGE lapses on its own; CLOSED
    needs nothing. Returned as (state, note)."""
    p_plain, g_plain, p_bust, g_bust = codes
    if p_bust == 200 or g_bust == 200:
        return 'ORIGIN', 'the origin still serves it after a cache buster - a fix, not a wait'
    if p_plain == 200 or g_plain == 200:
        return 'EDGE', 'an edge copy of a path the origin has dropped - nothing to do but wait'
    return 'CLOSED', 'gone on both hosts, plain and cache-busted'


with ThreadPoolExecutor(max_workers=3) as ex:
    res = list(ex.map(probe, HOSTS))

bad = [r for r in res if r['root_status'] in (429, 503) or r['bank_status'] in (429, 503)]
if bad:
    print('NOT-RUN: a host answered 429/503 (%s). That is our own request rate, not a property of'
          ' the hosts. No verdict.' % ', '.join(r['host'] for r in bad))
    print('  exit 3')
    sys.exit(3)
fails = [r['host'] for r in res if r['root_status'] != 200 or r['bank_status'] != 200]
if fails:
    print('NOT-RUN: a host did not answer 200 for the page or the bank (%s). No verdict.' % ', '.join(fails))
    print('  exit 3')
    sys.exit(3)

SAMPLE = sample_documents(res)
sample_div = []
sample_edge = []
if SAMPLE:
    throttled = [r[0] for r in SAMPLE['pairs'] if any(c in (429, 503) for c in r[1:] if c)]
    sample_div = []      # ours to fix: the origin still serves a deleted path, or survivors differ
    sample_edge = []     # an edge copy that lapses on its own
    for r in SAMPLE['pairs']:
        p = r[0]
        if p in throttled:
            continue
        if p in DELETED:
            state, _ = deleted_state(r[1:])
            if state == 'ORIGIN':
                sample_div.append(p)
            elif state == 'EDGE':
                sample_edge.append(p)
        elif r[1] != r[2]:
            sample_div.append(p)


FIELDS = [('entry_norm_sha', 'entry, base-normalised', True), ('entry_bytes', 'entry bytes served', False),
          ('entry_assets', 'entry asset sizes', True),
          ('items', 'items (gulf+nclex)', True),
          ('cases', 'case items', True), ('sitemap_urls', 'sitemap URLs', True),
          ('own_origin_pdfs', 'own-origin document PDFs', True),
          ('own_origin_cards', 'cards serving our own copy', True),
          ('link_only_cards', 'cards linking out only', True),
          ('external_pdf_links', 'external document links', True),
          ('doc_cards', 'document cards', True),
          ('documents_stamp', '/documents/ sweep stamp', True),
          ('documents_cadence', '/documents/ cadence sentence', True),
          ('forms_stamp', '/forms/ sweep stamp', True),
          ('forms_cadence', '/forms/ cadence sentence', True),
          ('built_at', 'built_at', False)]
INFO = {'built_at': 'a content clock on github.io, not a deployment time',
        'entry_bytes': 'the /nursegulf/ base path, 13 chunk references on github.io'}


MASKS = [
    ('documents probe_at and per-row last_verified',
     'not compared, differs by build moment, fix in flight'),
]


def verdict(a, b, SAMPLE, sample_div, sample_edge, write=True):
    """Every pass/fail line this instrument prints, and its exit status, from one list.

    On 15 Dec 2026 the tool printed 'DIVERGENT: 1 comparable field(s) differ' and exited 0 under one
    harness: the verdict came from one list and the exit status from another. Both now come from `div`
    inside this function, so a field that can print DIVERGENT cannot leave the process green. The last
    line printed is the exit status the tool itself claims, so a caller that drops $? still has it.

    write=False runs every comparison and writes no file; --self-test uses it to prove the status
    follows the verdict in both directions.
    """
    div = []
    stale = []          # (label, host, minutes) for every host past the staleness bound
    # The columns are as wide as the widest value, because two values that differ must never print as
    # identical prefixes. At 26 characters this table said DIFFERS over two stamps that both read
    # "...15 Dec 2026, 06", and a reader who trusts the columns over the verdict line cannot see it.
    width = 26
    for k, _, _ in FIELDS:
        width = max(width, len(str(a.get(k))), len(str(b.get(k))))
    width = min(width, 60)
    print('hostparity: question - are the two hosts serving the same product, and if a field differs,'
          ' is it the build or the base path?')
    print('hostparity: %s vs %s, read %s' % (a['host'], b['host'], a['at']))
    print('  %-30s %-*s %-*s %s' % ('field', width, a['host'], width, b['host'], 'verdict'))
    # Every deliberate non-comparison, named on every run. A field that quietly leaves the comparison is
    # how a green comes to mean less than it looks like it means: this instrument masked the documents
    # probe timestamp and the per-row verification stamp inside the entry bundle and said so only in a
    # comment, while those two were the fields the hosts actually disagreed on.
    for name, why in MASKS:
        print('  MASKED %s: %s' % (name, why))
    print('  NOT MASKED: the /documents/ and /forms/ sweep stamps - both are compared as served.')
    if SAMPLE:
        agree = SAMPLE['picked'] - len(sample_div) - len(sample_edge)
        print('  own-origin sample: %d of %d files agree by request (%d deleted-path members, plus files %d-%d of %d)'
              % (agree, SAMPLE['picked'], SAMPLE['fixed'], SAMPLE['offset'], SAMPLE['offset'] + (SAMPLE['picked'] - SAMPLE['fixed']) - 1, SAMPLE['of']))
        if SAMPLE['fixed']:
            print('  deleted paths, %s plain / busted | %s plain / busted' % (a['host'], b['host']))
        for r in SAMPLE['pairs']:
            p = r[0]
            if p in DELETED:
                state, note = deleted_state(r[1:])
                print('    %-11s %s: %s=%s/%s  %s=%s/%s  %s'
                      % (state, p.split('/')[-1], a['host'], r[1], r[3], b['host'], r[2], r[4],
                         '' if state == 'CLOSED' else note))
            elif p in sample_div:
                print('    DIFFERS document %s: %s=%s  %s=%s' % (p.split('/')[-1], a['host'], r[1], b['host'], r[2]))
    print('  raw entry names: %s=%s  %s=%s' % (a['host'], a.get('entry'), b['host'], b.get('entry')))
    # The content behind each asset the entry loads, printed whether or not it agrees. This is the
    # line that would have caught the 16 Dec divergence while the normalised entry hash still said
    # "same": pages.dev's SnleExam chunk was 26,295 B and github.io's was 26,565 B.
    def amap(key):
        return (dict(x.split(':', 1) for x in (a.get(key) or []) if ':' in x),
                dict(x.split(':', 1) for x in (b.get(key) or []) if ':' in x))
    sa, sb = amap('entry_assets')
    ha, hb = amap('entry_asset_hashes')
    if not sa and not sb:
        print('  entry assets: neither host named an asset - NOT-RUN for this field')
    else:
        diff = sorted(k for k in set(sa) | set(sb) if sa.get(k) != sb.get(k))
        if diff:
            print('  entry assets: %s=%d %s=%d | size differs for %d: %s'
                  % (a['host'], len(sa), b['host'], len(sb), len(diff),
                     ', '.join('%s(%s/%s B)' % (k, sa.get(k, '-'), sb.get(k, '-')) for k in diff[:6])))
        else:
            print('  entry assets: same size for all %d referenced asset(s)' % len(sa))
        # A NAMED EXPECTED-DIFFERENCE CLASS, printed on every run rather than masked away: the same
        # source built twice gets different minified identifier names, at identical length. If that
        # explanation is ever wrong the sizes will disagree and the line above fails, and if a chunk
        # changes length without changing its identifier names it fails too.
        same_size_diff_hash = sorted(k for k in set(sa) & set(sb) if sa[k] == sb[k] and ha.get(k) != hb.get(k))
        if same_size_diff_hash:
            print('  entry assets: expected class - %d asset(s) differ only in minified identifiers at'
                  ' equal size (%s). Not a code difference and not failed; a size change would fail.'
                  % (len(same_size_diff_hash), ', '.join(same_size_diff_hash[:5])))
    # The generation the two hosts are on. A two-phase publisher serves the new build on one host
    # before the other, so a field differing across generations is a lag, not a disagreement; the
    # fields are only asserted identical when both hosts name the same sweep.
    gens = {k: (a.get(k) == b.get(k) and a.get(k) not in (None, '')) for k, _ in STAMP_KEYS}
    level = all(gens.values())
    def cell(k, v):
        # An asset set is a list; printing it in a 60-character column would truncate two different
        # sets to the same prefix, which is the failure this instrument already had once.
        if k == 'entry_assets':
            return '%d names' % len(v or [])
        return str(v)[:width]
    for k, label, comparable in FIELDS:
        same = a.get(k) == b.get(k)
        stamp_field = k in gens
        if same:
            v = 'same'
        elif stamp_field:
            v = 'LAG (different generation; each host aged against the clock below)'
        elif comparable and not level:
            v = 'differs (LAG: the hosts are a generation apart, informational)'
        elif comparable:
            v = 'DIFFERS'; div.append((k, a.get(k), b.get(k)))
        else:
            v = 'differs (expected: %s)' % INFO.get(k, 'informational')
        print('  %-30s %-*s %-*s %s' % (label, width, cell(k, a.get(k)), width, cell(k, b.get(k)), v))
    # Ages against the clock, printed for every run whether or not anything is wrong: an age is the
    # only figure that says whether a host is late, and comparing the two stamps to each other cannot
    # tell a host that is 20 minutes into a build from a host that stopped sweeping six hours ago.
    now_min = now_minutes()
    for key, label in STAMP_KEYS:
        sa, sb = a.get(key), b.get(key)
        aa = stamp_age(sa, now_min, AGE_TEST.get(a['host'], 0))
        ab = stamp_age(sb, now_min, AGE_TEST.get(b['host'], 0))

        def cell(h, st, age):
            if age is None:
                return '%s %s' % (h, 'no stamp served' if not st else 'stamp unparsed (%r)' % st)
            return '%s %.1f min old (%s)' % (h, age, st)
        ca, cb = cell(a['host'], sa, aa), cell(b['host'], sb, ab)
        over = [h for h, age in ((a['host'], aa), (b['host'], ab))
                if age is not None and age > STAMP_BOUND_MIN]
        if over:
            div.append((key + '_age',
                        '%.1f min old (%s)' % (aa if aa is not None else 0, sa),
                        '%.1f min old (%s)' % (ab if ab is not None else 0, sb)))
            for h, age in ((a['host'], aa), (b['host'], ab)):
                if age is not None and age > STAMP_BOUND_MIN:
                    stale.append((label, h, age))
            v = 'FAIL: past the %d-minute bound on %s' % (STAMP_BOUND_MIN, ', '.join(over))
        elif (aa is None) != (ab is None):
            # One page serves the sentence, the other does not. There is no generation to compare and
            # no age to judge, so this is a content divergence at any generation: FAIL.
            div.append((key + '_stamp', ca, cb))
            v = 'FAIL: the stamp is served by one host only'
        elif aa is not None and sa != sb:
            v = 'LAG: a generation apart, both inside the %d-minute bound' % STAMP_BOUND_MIN
        elif sa == sb:
            v = 'same generation'
        else:
            v = 'no stamp on either host'
        print('  %-24s %s | %s | %s' % (label + ' stamp age', ca, cb, v))
    if write:
        json.dump({'at': a['at'], 'hosts': res, 'divergences': div}, open('/tmp/hostparity.json', 'w'), indent=1)
    # How long have they disagreed? A divergence for the length of a publish is the normal shape; one
    # that lasts much longer is a host serving a stale bank rather than lagging, and those two look
    # identical in a table with no clock in it.
    STATE = os.environ.get('HOSTPARITY_STATE', '/tmp/hostparity-state.json')
    now = time.time()
    st = {}
    try:
        st = json.load(open(STATE))
    except Exception:
        st = {}
    fields = sorted(k for k, _, _ in div)
    if sample_div:
        fields = sorted(set(fields) | {'own_origin_sample'})
    if sample_edge:
        fields = sorted(set(fields) | {'own_origin_edge_copy'})
    if SAMPLE and write:
        json.dump({'at': a['at'], 'sample': SAMPLE, 'origin_mismatch': sample_div,
                   'edge_copy': sample_edge}, open('/tmp/hostparity-sample.json', 'w'), indent=1)
    if fields and st.get('fields') == fields and st.get('since'):
        since = st['since']
    else:
        since = now if fields else None
    # The edge duration is anchored to when the edge state first appeared, and kept until it clears.
    # Keying it to the field list meant a cosmetic change to the list reset the clock: on 14 Dec the
    # edge copy read 31 minutes against a real 111, which understates a rights exposure by exactly the
    # amount of time the number exists to measure. EDGE -> CLOSED -> EDGE is a new exposure and starts
    # again; a wording change is not.
    # Where the anchor lives matters: /tmp is one wipe from forgetting, and an instrument that forgets
    # reports a confident small number, which is worse than one that never knew. The durable copy is
    # guardian/edge-anchor.json on the branch, read first; /tmp carries it between runs inside a session.
    CLONE = os.environ.get('CLONE', '/tmp/guardian')   # bootstrap.sh clones the branch here
    ANCHOR = os.environ.get('HOSTPARITY_ANCHOR', os.path.join(CLONE, 'guardian', 'edge-anchor.json'))
    anchor_since = None
    anchor_src = None
    for path_, label in ((ANCHOR, 'guardian/edge-anchor.json'), (STATE, 'session state')):
        try:
            v = json.load(open(path_)).get('edge_since')
            if v:
                anchor_since, anchor_src = v, label
                break
        except Exception:
            continue
    edge_since = anchor_since
    if sample_edge and not edge_since:
        edge_since = now
        anchor_src = 'started this run - commit guardian/edge-anchor.json to keep it'
    if not sample_edge:
        edge_since = None
    if write:
        json.dump({'since': since, 'fields': fields, 'last': now, 'edge_since': edge_since},
                  open(STATE, 'w'), indent=1)
    if sample_edge and anchor_since and abs(anchor_since - edge_since) < 1:
        pass
    elif sample_edge:
        print('  ANCHOR: edge_since %s is not on the branch yet - guardian/edge-anchor.json should carry'
              ' {"edge_since": %d} (%sZ)'
              % (time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(edge_since)), edge_since,
                 time.strftime('%H:%M', time.gmtime(edge_since))))
    if sample_edge and edge_since:
        print('  edge copy open for %.0f min (since %sZ, anchor from %s), %d path(s)'
              % ((now - edge_since) / 60.0, time.strftime('%H:%M', time.gmtime(edge_since)),
                 anchor_src or 'session state', len(sample_edge)))
    if fields and not (fields == ['own_origin_edge_copy']):
        mins = (now - since) / 60.0
        print('  divergent for %.0f min (since %sZ) on: %s'
              % (mins, time.strftime('%H:%M', time.gmtime(since)), ', '.join(fields)))
        # Only the fields a publish moves can be "stale rather than lagging". own_origin_pdfs diverges
        # until the document swap lands and has nothing to do with publish timing, so a hint fired on it
        # would be wrong every cycle and would teach everyone to skip the line.
        PUBLISH_MOVES = {'entry_norm_sha', 'entry_bytes', 'items', 'cases', 'built_at'}
        if mins >= 15 and (set(fields) & PUBLISH_MOVES):
            print('  LONGER THAN A PUBLISH WINDOW: a batch normally shows on both hosts within minutes.'
                  ' Past fifteen, treat it as a host serving a stale bank rather than lagging - check the'
                  ' bank totals against each host\'s build clock, not just the fact that they differ.')
    if sample_edge and not (div or sample_div):
        print('  NOT A PASS: %d deleted path(s) still answer 200 plain and 404 cache-busted, which is an'
              ' edge copy of a path the origin has dropped. Nothing to do but wait; it lapses on its own.'
              % len(sample_edge))
    if div or sample_div:
        content = [k for k, _, _ in div if not k.endswith('_age')]
        if stale and not content and not sample_div:
            # THE SENTENCE MUST READ THE STATE IT FOUND. Until 22 December this printed "The other host
            # is current, so this is one host that stopped sweeping" whenever the only divergence was an
            # age, and at 13:56Z that day it printed it while BOTH hosts read 368.0 min on /forms/ - a red
            # line asserting the opposite of its own numbers, because the sentence had been written for
            # the one-host case and never checked which one it was in. Both stale is the collector
            # having stopped; one stale is that host having stopped. They are different findings and the
            # line now says which it found.
            line = ', '.join('%s %.1f min on %s' % (h, age, label) for label, h, age in stale)
            by_label = {}
            for label, h, age in stale:
                by_label.setdefault(label, []).append(h)
            both = [l for l, hosts in by_label.items() if len(hosts) > 1]
            one = [l for l, hosts in by_label.items() if len(hosts) == 1]
            if both and not one:
                print('  STALE: %s past the %d-minute bound on BOTH hosts. No host is current, so this'
                      ' is the collector that stopped sweeping rather than one host lagging the other -'
                      ' each age above is that host\'s own, shown with the stamp it came from.'
                      % (line, STAMP_BOUND_MIN))
            elif one and not both:
                print('  STALE: %s past the %d-minute bound on one host. The other host is current, so'
                      ' this is one host that stopped sweeping rather than two current builds disagreeing'
                      ' - the number that matters is the age, and it is shown above with the stamp it came'
                      ' from.' % (line, STAMP_BOUND_MIN))
            else:
                print('  STALE: %s past the %d-minute bound, on both hosts for some field(s) and one for'
                      ' others. Read the ages above: a field stale on both hosts means the collector'
                      ' stopped, a field stale on one means that host did.' % line)
        else:
            print('  DIVERGENT: %d comparable field(s) differ and %d of %d sampled documents disagree by'
                  ' request. A visitor gets a different product depending on which address they typed.'
                  % (len(div), len(sample_div), SAMPLE['picked'] if SAMPLE else 0))
        for k, x, y in div:
            print('    %s: %s=%s  %s=%s' % (k, a['host'], x, b['host'], y))
        if sample_div:
            print('    own_origin_sample: %d of %d differ - see /tmp/hostparity-sample.json'
                  % (len(sample_div), SAMPLE['picked']))
        SUMMARY['line'] = summary_line(len(FIELDS), [k for k, _, _ in div], level, stale,
                                       len(sample_div), SAMPLE['picked'] if SAMPLE else 0,
                                       sample_edge, time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(now)))
        print('  written /tmp/hostparity.json' if write else '  (self-test: nothing written)')
        return 1
    if not level:
        print('  LAG: the hosts are a generation apart - one serves the new build, the other has not'
              ' been rebuilt yet. Both stamps are inside the %d-minute bound, so this is the publisher'
              ' moving, not a host serving a stale bank.' % STAMP_BOUND_MIN)
        SUMMARY['line'] = summary_line(len(FIELDS), [k for k, _, _ in div], level, stale,
                                       len(sample_div), SAMPLE['picked'] if SAMPLE else 0,
                                       sample_edge, time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(now)))
        print('  written /tmp/hostparity.json' if write else '  (self-test: nothing written)')
        return 0
    print('  PARITY: every comparable field agrees at one generation.')
    SUMMARY['line'] = summary_line(len(FIELDS), [k for k, _, _ in div], level, stale,
                                   len(sample_div), SAMPLE['picked'] if SAMPLE else 0,
                                   sample_edge, time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(now)))
    print('  written /tmp/hostparity.json' if write else '  (self-test: nothing written)')
    return 0


SUMMARY = {}


def summary_line(compared, differing, same_generation, stale, sample_diff, sample_total,
                 edge_paths, stamp):
    """The last line of every run: what was compared, what differs, and which generation the hosts
    are on. Pure, so self_test() can assert it.

    WHY THIS EXISTS (main, 23 Dec 2026 10:32 Cairo). This instrument printed LAG and exited 0, and a
    receipt that kept only the tail said "hostparity exit 0" while the two hosts were a generation
    apart - the same shape as servedparity.py saying "6 files, exit 0" while /courses/index.json was
    diverged on what a reader sees. The name is right for this one (it names what it compares); the
    missing piece was the count. So every run now ends with how many fields were compared, how many
    differ and which, and whether the hosts are at one generation or two, whatever the exit code says.
    """
    parts = ['%d of %d comparable field(s) differ' % (len(differing), compared)]
    if differing:
        parts.append('named: ' + ', '.join(differing))
    parts.append('hosts ' + ('at one generation' if same_generation else 'a generation apart (LAG)'))
    if stale:
        parts.append('%d stamp(s) past the bound: %s'
                     % (len(stale), ', '.join('%s on %s %.1f min' % (label, h, age)
                                              for label, h, age in stale)))
    if sample_total:
        parts.append('%d of %d sampled document(s) differ' % (sample_diff, sample_total))
    if edge_paths:
        parts.append('%d retired path(s) still open on the edge' % len(edge_paths))
    return 'verdict at %s: %s' % (stamp, '; '.join(parts))


def self_test():
    """Prove the rule, not just the exit status.

    Two things are proved here. That the exit status follows the verdict: all agree -> 0, a comparable
    field differs at one generation -> 1. And that the new generation rule holds in both directions:
    one generation apart inside the bound -> 0 with both ages named, one host past the bound -> 1, and
    the case the old rule could not express - same generation, different content -> 1 immediately.
    """
    base = 29_000_000          # a fixed epoch minute, so the ages below are exact
    os.environ['HOSTPARITY_NOW'] = str(base)

    def st(age):
        y, mo, d, hh, mm = time.gmtime((base - age) * 60)[:5]
        return 'last sweep %d %s %d, %02d:%02d UTC' % (d, list(MONTHS)[mo - 1], y, hh, mm)

    template = {k: 'x' for k, _, _ in FIELDS}
    template.update({'host': 'h', 'base': 'https://e/', 'at': 'now', 'entry': 'index-x.js',
                     'root_status': 200, 'bank_status': 200,
                     'documents_stamp': st(20), 'forms_stamp': st(20)})
    a = dict(template); a['host'] = 'a'
    b = dict(template); b['host'] = 'b'
    cases = [('one generation, all agree', a, b, 0),
             ('one generation, entry differs', a, dict(b, entry_norm_sha='y'), 1),
             ('one generation, a count differs', a, dict(b, own_origin_cards=1), 1),
             # The 16 Dec 2026 case, reconstructed: the normalised entry hash is identical and the
             # content behind one asset the entry loads is not. Before this was compared, exit 0.
             ('one generation, same normalised entry, different asset content',
              dict(a, entry_assets=['SnleExam:26295']),
              dict(b, entry_assets=['SnleExam:26565']), 1),
             ('one generation, asset content identical',
              dict(a, entry_assets=['SnleExam:26565']),
              dict(b, entry_assets=['SnleExam:26565']), 0),
             # Same size, different content hash: the minifier's identifier choice. Must NOT fail.
             ('one generation, same size, different content hash',
              dict(a, entry_assets=['SnleExam:26565'], entry_asset_hashes=['SnleExam:aaaa1111']),
              dict(b, entry_assets=['SnleExam:26565'], entry_asset_hashes=['SnleExam:bbbb2222']), 0)]
    lag_b = dict(b, documents_stamp=st(200))
    cases.append(('a generation apart, both inside the bound', a, lag_b, 0))
    cases.append(('a generation apart, content differs -> LAG not failure', a, dict(lag_b, items=1), 0))
    cases.append(('one host past the 360-minute bound', a, dict(b, documents_stamp=st(400)), 1))
    cases.append(('forms stamp past the bound', a, dict(b, forms_stamp=st(500)), 1))
    cases.append(('stamp missing on one host, other serving it', a, dict(b, documents_stamp=''), 1))
    cases.append(('stamp missing on both hosts', dict(a, documents_stamp=''), dict(b, documents_stamp=''), 0))
    bad = 0
    for name, x, y, want in cases:
        code = verdict(x, y, None, [], [], write=False)
        if code != want:
            bad += 1
        print('  %-4s %-52s want exit %d, got %d' % ('PASS' if code == want else 'FAIL', name, want, code))
    # The aged run proves the FAIL path names the host and its own age, not just that it exits 1.
    # ---- THE STAMP-VERSUS-RECORD RULE. The race that produced two false FAILs on 19 December, the
    # real lag it must still catch, and the unanswered re-read that must not pass. Every case runs
    # through the rule that was in place before the change as well, so the control proves the change
    # was needed instead of asserting it.
    def rec(age):
        y, mo, d, hh, mm = time.gmtime((base - age) * 60)[:5]
        return '%d-%02d-%02dT%02d:%02d:00Z' % (y, mo, d, hh, mm)

    def old_rule(stamp, last):
        """The rule before 19 December: one read of the record, judged on it."""
        sm = stamp_minutes(stamp)
        t = _record_minutes(last) if last else None
        if sm is None or t is None:
            return False
        return abs(sm - t) <= 2

    def reads(*seq):
        calls = {'n': 0}

        def read(refetch=False):
            i = min(calls['n'], len(seq) - 1)
            calls['n'] += 1
            return seq[i], 'fixture'
        return read

    page = st(20)
    record_cases = [
        ('page agrees with the record', page, reads(rec(20)), True, 'agrees'),
        ('page newer than record, re-read carries it', page, reads(rec(400), rec(20)), True, 're-read and agreed'),
        ('record not yet carrying the sweep, inside the ahead bound', page, reads(rec(200), rec(200)), None,
         'record not yet carrying'),
        ('page ahead past the ahead bound after a re-read', page, reads(rec(400), rec(400)), False,
         'past the 300-minute bound'),
        ('page behind the record by 180 minutes', st(200), reads(rec(20)), False, 'behind the record by 180 minutes'),
        ('no record to check against -> NOT-RUN, not a disagreement', page, reads(None), None,
         'cannot read the liveness record'),
    ]
    for name, pg, read, want_ok, want_text in record_cases:
        ok, line = stamp_against_record(pg, read)
        good = (ok is want_ok) and (want_text in line)
        if not good:
            bad += 1
        print('  %-4s %-52s ok=%s %s' % ('PASS' if good else 'FAIL', name, ok, line[:100]))
    # ---- THE ABSENT REPO, PLANTED. The defect this fixes is invisible whenever the clone is present,
    # which is why it survived every run on 24 December: with no repo, liveness() returns
    # (None, 'no repo to read state/liveness from'), the old code appended that to lv_bad exactly like
    # a disagreement, and the run exited 1 with the same sentence as a real finding. So the test takes
    # the repo away and requires the whole path to say NOT-RUN - and the control above still requires
    # a real disagreement to come back False.
    global REPO
    saved_repo = REPO
    try:
        REPO = None
        last, written = liveness('documents-recheck')
        ok, line = stamp_against_record(page, lambda refetch=False: liveness('documents-recheck'))
        good = (last is None and 'no repo' in (written or '')
                and ok is None and 'cannot read the liveness record' in line)
        if not good:
            bad += 1
        print('  %-4s %-52s ok=%s %s'
              % ('PASS' if good else 'FAIL', 'absent repo -> NOT-RUN, never a disagreement',
                 ok, line[:80]))
        fetch = refresh_main()
        good = 'no repo' in (fetch or '')
        if not good:
            bad += 1
        print('  %-4s %-52s %s'
              % ('PASS' if good else 'FAIL', 'absent repo -> the fetch says so too', fetch))
    finally:
        REPO = saved_repo
    # ---- THE LAG CLASSIFICATION. The benign case must not print the failure word, and the same
    # numbers after a publish must not print the benign one. The unreadable case keeps the red,
    # because a lag nobody could classify must not inherit LAG.
    lag_cases = [
        ('behind, no publish since the record', 249, (False, 'last publish 2026-12-24T04:47:33Z, record written 2026-12-24T09:06:00Z'), LAG, 'no publish since'),
        ('behind, a publish landed after the record', 249, (True, 'published 2026-12-24T09:20:00Z, record written 2026-12-24T09:06:00Z'), 'fail', 'did not carry it'),
        ('behind, publish stamp unreadable', 249, (None, 'deploy-source.json unreadable'), 'fail', 'cannot be called a LAG'),
    ]
    for name, minutes, publish, want, want_text in lag_cases:
        lag_verdict, why = behind_verdict(minutes, publish)
        good = (lag_verdict == want) and (want_text in why)
        if not good:
            bad += 1
        print('  %-4s %-52s %s %s' % ('PASS' if good else 'FAIL', name, lag_verdict, why[:80]))
    old_ok = old_rule(page, rec(400))
    if old_ok is not False:
        bad += 1
    print('  %-4s %-52s old rule on the race inputs: %s'
          % ('PASS' if old_ok is False else 'FAIL', 'the old rule fails the race case',
             'FAIL (the change was needed)' if old_ok is False else 'pass - the change was not needed'))
    # ---- THE CLOSING LINE. A tail-only receipt must not be able to read as parity while the hosts
    # are apart or a field differs, and the line must name what differs rather than counting only.
    summary_cases = [
        ((9, [], True, [], 0, 10, [], 'T'),
         '0 of 9 comparable field(s) differ; hosts at one generation'),
        ((9, ['items'], True, [], 0, 10, [], 'T'),
         '1 of 9 comparable field(s) differ; named: items; hosts at one generation'),
        ((9, [], False, [], 0, 10, [], 'T'),
         'hosts a generation apart (LAG)'),
        ((9, ['documents_stamp_age'], False, [('documents', 'pages.dev', 400.0)], 3, 10, ['a'], 'T'),
         '3 of 10 sampled document(s) differ'),
        ((9, ['documents_stamp_age'], False, [('documents', 'pages.dev', 400.0)], 0, 10, ['a'], 'T'),
         '1 stamp(s) past the bound: documents on pages.dev 400.0 min'),
        ((9, [], False, [], 0, 10, ['a', 'b'], 'T'),
         '2 retired path(s) still open on the edge'),
    ]
    for args, want in summary_cases:
        got = summary_line(*args)
        good = want in got
        if not good:
            bad += 1
        print('  %-4s %-52s %s' % ('PASS' if good else 'FAIL', want[:52], got[:110]))
    print('self-test: %s' % ('PASS' if not bad else 'FAIL'))
    return 1 if bad else 0


if __name__ == '__main__':
    for i, arg in enumerate(sys.argv[1:]):
        if arg == '--age-test' and i + 2 < len(sys.argv):
            host, _, mins = sys.argv[i + 2].partition('=')
            AGE_TEST[host] = int(mins or 0)
        elif arg.startswith('--age-test='):
            host, _, mins = arg.split('=', 1)[1].partition('=')
            AGE_TEST[host] = int(mins or 0)
    if '--self-test' in sys.argv[1:]:
        sys.exit(self_test())
    code = verdict(res[0], res[1], SAMPLE, sample_div, sample_edge)
    # Each stamp is also checked against the liveness record, because two hosts agreeing on a stamp
    # only proves they were built from the same tree. A stamp can name a sweep that never ran, and
    # only the record can settle that.
    lv_bad = []
    lv_notrun = []
    lag_bad = []
    print('  each stamp against the liveness record, the only independent record that a collector ran:')
    for key, label in STAMP_KEYS:
        def read_record(job=LIVENESS[key]):
            def read(refetch=False):
                note = refresh_main() if refetch else ''
                last, written = liveness(job)
                return last, (written if not note else '%s (fetch: %s)' % (written, note))
            return read
        reader = read_record()
        for (host, base), rec in zip(HOSTS, res):
            ok, line = stamp_against_record(rec.get(key), reader)
            tag = 'ok  ' if ok else ('n/a ' if ok is None else 'FAIL')
            if ok is False and 'page behind the record' in line:
                m = re.search(r'behind the record by (\d+) minutes', line)
                minutes = int(m.group(1)) if m else 0
                _, written = liveness(LIVENESS[key])
                verdict, why = behind_verdict(minutes, publish_since(base, written))
                if verdict == LAG:
                    print('    %-10s %-12s %s %s' % (host, label, 'LAG ', why))
                    lag_bad.append('%s %s: %s' % (host, label, why))
                    continue
                line = why
            print('    %-10s %-12s %s %s' % (host, label, tag, line))
            if ok is False:
                lv_bad.append('%s %s: %s' % (host, label, line))
            elif ok is None and 'cannot read the liveness record' in line:
                # Only the instrument's own blindness is NOT-RUN. A page that carries no sweep stamp
                # is a fact about the page, not about this check's ability to read, and it stays the
                # n/a row it always was rather than turning every run red until the stamp returns.
                lv_notrun.append('%s %s: %s' % (host, label, line))
    if lag_bad:
        print('  stamp-versus-liveness: %d page(s) LAG behind the record with no publish since it was'
              ' written - exit 4 unless something else is red' % len(lag_bad))
        if code == 0:
            code = 4
        if SUMMARY.get('line'):
            SUMMARY['line'] += '; %d page(s) LAG behind the record (%s)' % (
                len(lag_bad), '; '.join(lag_bad))
    if lv_bad:
        print('  stamp-versus-liveness: %d disagreement(s), so exit 1 whatever the hosts said to each'
              ' other' % len(lv_bad))
        code = 1
        # THE CLOSING LINE CARRIES THIS TOO. On 23 Dec at 10:30Z the run ended "0 of 16 comparable
        # field(s) differ; hosts a generation apart (LAG)" and exited 1, because a page's own sweep
        # stamp disagreed with the liveness record - and the line a tail-only receipt keeps said nothing
        # about it. A count that leaves out the reason for the exit code is the same defect as a name
        # that claims more than the check.
        if SUMMARY.get('line'):
            SUMMARY['line'] += '; %d stamp(s) disagree with the liveness record (%s)' % (
                len(lv_bad), '; '.join(lv_bad))
    if lv_notrun:
        print('  stamp-versus-liveness: NOT-RUN for %d stamp(s) - this check could not read what it'
              ' compares, so it has no verdict on them' % len(lv_notrun))
        for n in lv_notrun:
            print('    NOT-RUN %s' % n)
        if code == 0:
            code = 3
        if SUMMARY.get('line'):
            SUMMARY['line'] += '; liveness NOT-RUN for %d stamp(s), could not read: %s' % (
                len(lv_notrun), '; '.join(lv_notrun))
    if SUMMARY.get('line'):
        print('  ' + SUMMARY['line'])
    print('  exit %d' % code)
    sys.exit(code)
