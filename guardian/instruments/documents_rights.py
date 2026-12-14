#!/usr/bin/env python3
"""documents_rights.py - what the /documents/ library actually serves, and whether it may.

Reads the /documents/ page on both hosts, takes every card that serves a PDF from our own origin,
downloads it, reads the whole document with pdftotext, and looks for an explicit restriction
statement in the document's own words. For every document that carries one it verifies the issuer's
own URL for the same document and emits a swap-sheet row the publish lane can apply unchanged.

Output is the swap sheet, not a report:
  card_id, current_path, current_sha256, issuer_url, fetch_status, edition_evidence,
  restriction_statement, action, delete_file   (+ not_actionable_reason where it applies)

Rate discipline: three workers, spacing inside each worker, and a 429 or 503 from either host is
NOT-RUN with exit 3 - this fetches 64 PDFs and would otherwise be the instrument that gets us
throttled. A loose match list is printed every run so tightening a rule never hides a document.

Not covered: whether the issuer permits redistribution in the absence of any statement. A document
with no restriction language is not cleared; it is only unflagged.
"""
import hashlib, json, os, re, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

HOSTS = [('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf')]
WORKERS, SPACING, CACHE = 3, 0.12, '/tmp/docrights'
UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
      '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
# A strong phrase asserts a restriction on its own.
STRONG = [r'all rights reserved', r'may not be used, reproduced or disseminated',
          r'shall not be copied', r'may not be reproduced', r'not open access',
          r'without (the )?(prior )?written permission', r'reproduction (is )?prohibited',
          r'no part of this (publication|article|book) may', r'not for resale']
COPY = re.compile(r'(©\s*\d{4}|copyright\s*(©|\(c\))?\s*\d{4})')
NEAR = re.compile(r'(reserved|reproduc|copied|permission|prohibit|disseminat|restrict)')
LOOSE = re.compile(r'copyright')
# Encoded decision, 14 Dec 2026: the SCFHS hits are an exam-integrity clause about exam content and
# a footer on a blank form. Neither prohibits serving the file, so they are found but not actionable.
NOT_ACTIONABLE = {
    'Saudi Commission for Health Specialties (SCFHS)':
        'hit is an exam-integrity clause about the exam content, or a footer on a blank form; '
        'neither prohibits serving the document itself (decision recorded 14 Dec 2026)',
}

os.makedirs(CACHE, exist_ok=True)

def get(url, want_bytes=False):
    time.sleep(SPACING)
    try:
        r = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(r, timeout=45) as x:
            d = x.read()
            return x.status, x.headers.get('content-type'), d
    except Exception as e:
        return getattr(e, 'code', None) or 0, str(e)[:80], b''

def pdf_text(path):
    return subprocess.run(['pdftotext', '-q', path, '-'], capture_output=True, text=True).stdout

def fetch_pdf(url):
    name = url.rsplit('/', 1)[-1]
    p = os.path.join(CACHE, name)
    if os.path.exists(p) and os.path.getsize(p) > 1000:
        return p, None
    st, ct, d = get(url)
    if st in (429, 503):
        return None, st
    if st != 200 or not d.startswith(b'%PDF'):
        return None, st or 'not a PDF'
    open(p, 'wb').write(d)
    return p, None

def cards(host_url):
    st, ct, d = get(host_url + '/documents/')
    if st in (429, 503):
        return None, st
    h = d.decode('utf-8', 'replace')
    out = []
    for a in re.findall(r'(?s)<article class="doc-card".*?</article>', h):
        m = re.search(r'id="([^"]+)"', a)
        t = re.search(r'class="doc-title">(.*?)</h4>', a, re.S)
        def dd(label):
            x = re.search(r'<dt>%s</dt>\s*<dd>(.*?)</dd>' % label, a, re.S)
            return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', x.group(1))).strip() if x else None
        hrefs = re.findall(r'href="([^"]+)"', a)
        own = next((x for x in hrefs if x.startswith('/documents/files/')), None)
        ext = next((x for x in hrefs if x.startswith('http') and x.lower().endswith('.pdf')), None)
        out.append({'card_id': m.group(1) if m else None,
                    'title': re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', t.group(1))).strip() if t else None,
                    'issuer': dd('Issued by'), 'country': dd('Country'),
                    'own': own, 'ext': ext})
    return out, None

def restriction(txt):
    t = re.sub(r'\s+', ' ', txt)
    strong = []
    for p in STRONG:
        for m in re.finditer(p, t, re.I):
            strong.append(t[max(0, m.start() - 70):m.start() + 170].strip())
            break
    copy_hit = None
    for m in COPY.finditer(t):
        seg = t[max(0, m.start() - 90):m.start() + 120]
        if NEAR.search(seg):
            copy_hit = seg.strip(); break
    loose_only = bool(LOOSE.search(t)) and not strong and not copy_hit
    return strong, copy_hit, loose_only

rows, loose_list, notes, throttled = [], [], [], []
for host_name, base in HOSTS:
    cs, err = cards(base)
    if cs is None:
        throttled.append('%s/documents/ %s' % (host_name, err)); continue
    own_cards = [c for c in cs if c['own']]
    notes.append('%s: %d cards, %d serve a PDF from our origin' % (host_name, len(cs), len(own_cards)))
    def work(c):
        return c, fetch_pdf(base + c['own'])
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        results = list(ex.map(work, own_cards))
    for c, (p, err) in results:
        if p is None:
            if err in (429, 503): throttled.append('%s %s' % (host_name, c['own']))
            continue
        txt = pdf_text(p)
        strong, copy_hit, loose_only = restriction(txt)
        if loose_only:
            loose_list.append((host_name, c['card_id'], c['own']))
        if not strong and not copy_hit:
            continue
        rec = {'card_id': c['card_id'], 'title': c['title'], 'issuer': c['issuer'],
               'host': host_name, 'current_path': c['own'],
               'current_bytes': os.path.getsize(p),
               'current_sha256': hashlib.sha256(open(p, 'rb').read()).hexdigest(),
               'issuer_url': c['ext'],
               'restriction_statement': (strong[0] if strong else copy_hit)[:400]}
        if c['issuer'] in NOT_ACTIONABLE:
            rec['action'] = 'none - found but not actionable'
            rec['not_actionable_reason'] = NOT_ACTIONABLE[c['issuer']]
            rec['delete_file'] = None
            rec['fetch_status'] = None
        else:
            if not c['ext']:
                rec['action'] = 'hold - no issuer URL in the card'
                rec['fetch_status'] = None
            else:
                st, ct, d = get(c['ext'])
                rec['fetch_status'] = st
                rec['content_type'] = ct
                if st == 200 and d.startswith(b'%PDF'):
                    ext_p = os.path.join(CACHE, 'ext_' + hashlib.sha256(c['ext'].encode()).hexdigest()[:12] + '.pdf')
                    open(ext_p, 'wb').write(d)
                    a = re.sub(r'\s+', ' ', pdf_text(p))[:1500]
                    b = re.sub(r'\s+', ' ', pdf_text(ext_p))[:1500]
                    import difflib
                    ratio = round(difflib.SequenceMatcher(None, a, b).ratio(), 3)
                    rec['issuer_sha256'] = hashlib.sha256(d).hexdigest()
                    rec['edition_evidence'] = ('first-two-pages text ratio %.3f; identical to issuer file: %s'
                                               % (ratio, rec['issuer_sha256'] == rec['current_sha256']))
                    rec['action'] = ('swap card href from current_path to issuer_url, then delete the '
                                     'own-origin file') if ratio > 0.95 else 'hold - issuer file does not match'
                else:
                    rec['action'] = 'hold - issuer URL did not return a PDF'
        rows.append(rec)

if throttled:
    print('NOT-RUN: %d request(s) answered 429/503. That is our own request rate, not a property of'
          ' the documents. Nothing below is a finding.' % len(throttled))
    for t in throttled[:5]:
        print('  throttled:', t)
    sys.exit(3)

for n in notes:
    print(n)
actionable = [r for r in rows if r.get('action', '').startswith('swap')]
held = [r for r in rows if r.get('action', '').startswith('hold')]
found_na = [r for r in rows if 'not actionable' in r.get('action', '')]
print('  restrictions found: %d   actionable: %d   found-but-not-actionable: %d   held: %d'
      % (len(rows), len(actionable), len(found_na), len(held)))
for r in rows:
    print('   %-8s %-46s %-26s %s' % (r['host'], (r['card_id'] or '')[:46], (r['issuer'] or '')[:26], r['action'][:60]))
print('  loose-only (bare "copyright", not acted on): %d' % len(loose_list))
for h, cid, p in loose_list[:10]:
    print('     %-8s %s %s' % (h, cid, p))
out = '/tmp/documents_rights.json'
json.dump(rows, open(out, 'w'), indent=1)
print('  swap sheet written: %s (%d rows)' % (out, len(rows)))
