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

On 14 Dec 2026 pages.dev served 3,293 items on index-Cx5cWwci.js while github.io served 3,297 on
index-fAn2b1CY.js, and pages.dev served 64 own-origin PDFs where github.io served none. Both hosts
answered 200 and nothing was watching whether they agreed. That is what this checks.

Exit: 0 every comparable field agrees; 1 a field differs; 3 NOT-RUN (429/503, or a fetch failed).
Rate discipline: three workers, spacing, and a throttle is NOT-RUN rather than a finding.
"""
import hashlib, json, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

HOSTS = [('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf')]
UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
      '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
SPACING = 0.12

def get(url):
    time.sleep(SPACING)
    try:
        r = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(r, timeout=40) as x:
            return x.status, x.read().decode('utf-8', 'replace')
    except Exception as e:
        return getattr(e, 'code', None) or 0, ''

HASH = re.compile(rb'([A-Za-z0-9_./-]*?)-[A-Za-z0-9_-]{8}\.(js|css)\b')

def bundle(base, entry):
    """Entry bytes, its normalised size and hash. Normalisation removes the two things that differ
    between the hosts for the same source: the /nursegulf/ base path, and the chunk hash suffixes
    that cascade from it. Anything left is a real difference."""
    try:
        r = urllib.request.Request(base + '/assets/' + entry, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(r, timeout=45) as x:
            d = x.read()
    except Exception:
        return None, None, None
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
    return len(d), len(norm), hashlib.sha256(norm).hexdigest()

def probe(host):
    name, base = host
    out = {'host': name, 'base': base, 'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    st, root = get(base + '/')
    out['root_status'] = st
    m = re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)', root)
    out['entry'] = m.group(1) if m else None
    if out['entry']:
        raw_bytes, norm_bytes, norm_sha = bundle(base, out['entry'])
        out['entry_bytes'] = raw_bytes
        out['entry_norm_bytes'] = norm_bytes
        out['entry_norm_sha'] = norm_sha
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
        for a in arts:
            card_own = card_ext = 0
            for href in re.findall(r'href="([^"]+\.pdf)"', a):
                u = urllib.parse.urlparse(urllib.parse.urljoin(base + '/documents/', href))
                if u.netloc == host_netloc and u.path.startswith(base_path + '/documents/files/'):
                    own += 1; card_own += 1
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
    else:
        out['doc_cards'] = out['own_origin_pdfs'] = out['external_pdf_links'] = None
    return out

with ThreadPoolExecutor(max_workers=3) as ex:
    res = list(ex.map(probe, HOSTS))

bad = [r for r in res if r['root_status'] in (429, 503) or r['bank_status'] in (429, 503)]
if bad:
    print('NOT-RUN: a host answered 429/503 (%s). That is our own request rate, not a property of'
          ' the hosts. No verdict.' % ', '.join(r['host'] for r in bad))
    sys.exit(3)
fails = [r['host'] for r in res if r['root_status'] != 200 or r['bank_status'] != 200]
if fails:
    print('NOT-RUN: a host did not answer 200 for the page or the bank (%s). No verdict.' % ', '.join(fails))
    sys.exit(3)

FIELDS = [('entry_norm_sha', 'entry, base-normalised', True), ('entry_bytes', 'entry bytes served', False),
          ('items', 'items (gulf+nclex)', True),
          ('cases', 'case items', True), ('sitemap_urls', 'sitemap URLs', True),
          ('own_origin_pdfs', 'own-origin document PDFs', True),
          ('own_origin_cards', 'cards serving our own copy', True),
          ('link_only_cards', 'cards linking out only', True),
          ('external_pdf_links', 'external document links', True),
          ('doc_cards', 'document cards', True),
          ('built_at', 'built_at', False)]
INFO = {'built_at': 'a content clock on github.io, not a deployment time',
        'entry_bytes': 'the /nursegulf/ base path, 13 chunk references on github.io'}
a, b = res[0], res[1]
div = []
print('hostparity: %s vs %s, read %s' % (a['host'], b['host'], a['at']))
print('  %-30s %-26s %-26s %s' % ('field', a['host'], b['host'], 'verdict'))
print('  raw entry names: %s=%s  %s=%s' % (a['host'], a.get('entry'), b['host'], b.get('entry')))
for k, label, comparable in FIELDS:
    same = a.get(k) == b.get(k)
    if same:
        v = 'same'
    elif comparable:
        v = 'DIFFERS'; div.append((k, a.get(k), b.get(k)))
    else:
        v = 'differs (expected: %s)' % INFO.get(k, 'informational')
    print('  %-30s %-26s %-26s %s' % (label, str(a.get(k))[:26], str(b.get(k))[:26], v))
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
if fields and st.get('fields') == fields and st.get('since'):
    since = st['since']
else:
    since = now if fields else None
json.dump({'since': since, 'fields': fields, 'last': now}, open(STATE, 'w'), indent=1)
if fields:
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
if div:
    print('  DIVERGENT: %d comparable field(s) differ. A visitor gets a different product depending'
          ' on which address they typed.' % len(div))
    for k, x, y in div:
        print('    %s: %s=%s  %s=%s' % (k, a['host'], x, b['host'], y))
    print('  written /tmp/hostparity.json')
    sys.exit(1)
print('  PARITY: every comparable field agrees.')
print('  written /tmp/hostparity.json')
