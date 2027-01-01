#!/usr/bin/env python3
"""claimscheck.py - do the pages that claim what this site hosts still tell the truth?

Two served pages make a hosting claim: /forms/ and /documents/. Both say the documents are served
from this site, and both carry a counter line. On 14 Dec 2026 that claim went from true to false
without anything being added: four documents were correctly made link-only by the swap, the row
labels were updated to say "Not mirrored", and the page headers kept saying "each served from this
site". A reader sees the row and the header arguing with each other.

So the check is narrow on purpose: read the header sentences, read the counter line, count what the
rows actually do, and say whether they agree. It is a paragraph to read, not a crawl.

Exit: 0 the headers, counters and rows agree on every page and host; 1 a page contradicts itself;
3 NOT-RUN (a page did not answer 200).
"""
import re, sys, time, urllib.request

HOSTS = [('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf')]
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'

# The sentences that assert what the site serves. Exact strings, so a reword shows up as a change
# rather than passing silently: if one of these disappears the check must be re-read, not trusted.
CLAIMS = [
    'Most are mirrored here and served from this site',
    'where the publisher does not allow a copy',
    'linked to the body that publishes it',
    'Every official form, dated, and linked to the body that publishes it',
]
# A claim about serving copies is honest only when the same page also says where it may not serve
# one. Rewording alone must not turn a contradiction into a pass, so the qualifier is required: a
# page that drops it is contradicting again, and a page that keeps it is describing what it does.
QUALIFIERS = [
    'where the publisher does not allow a copy',
    "where a publisher's terms do not allow a copy",
]
COUNTER = re.compile(r"(\d+)\s+documents\s+·\s+(\d+)\s+verified(?:\s+·\s+(\d+)\s+open on the publisher's site)?(?:\s+·\s+(\d+)\s+taken down)?")


def get(url):
    time.sleep(0.15)
    try:
        r = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
        with urllib.request.urlopen(r, timeout=40) as x:
            return x.status, x.read().decode('utf-8', 'replace')
    except Exception:
        return 0, ''


def forms_rows(html):
    """Document rows carry class fg-row fg-ok, or fg-row fg-changed for a copy held back.

    A row is mirrored when it links a PDF on our origin. A changed row is a document the page
    still counts and still shows, with its copy deliberately down until the publisher's new file
    survives a sweep: it has no link of ours, so it is not mirrored, and it is still a row.

    COUNTING ONLY fg-ok IS HOW THIS CHECK CRIED WOLF ON 23 DECEMBER 2026. The forms sweep
    quarantined one document (Nurse Form 2F, file changed at the publisher), the page rendered it
    as fg-changed with "Our copy is down until the new version is confirmed", the counter went on
    saying 46 documents, and this instrument counted 45 rows and called the page contradictory on
    both hosts. The page was right and the counter was right; the selector was wrong. A page that
    shows a withheld row is doing the honest thing, and the check must count it.
    """
    out = []
    for chunk in html.split('class="fg-row')[1:]:
        kind = None
        if chunk.startswith(' fg-ok'):
            kind = 'ok'
        elif chunk.startswith(' fg-changed'):
            kind = 'changed'
        if kind is None:
            continue
        links = re.findall(r'href="([^"]+\.pdf)"', chunk)
        own = [l for l in links if '/documents/files/' in l or '/forms/files/' in l]
        text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', chunk))
        out.append({'title': text[:60].strip(), 'mirrored': bool(own), 'kind': kind})
    return out


def doc_cards(html):
    out = []
    for c in re.findall(r'(?s)<article class="doc-card".*?</article>', html):
        links = re.findall(r'href="([^"]+\.pdf)"', c)
        own = [l for l in links if '/documents/files/' in l or '/forms/files/' in l]
        text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', c))
        out.append({'title': text[:60].strip(), 'mirrored': bool(own)})
    return out


def check(host, base, path, parser):
    st, html = get(base + path)
    if st != 200:
        return {'host': host, 'path': path, 'status': st, 'verdict': 'NOT-RUN'}
    return check_html(host, path, html, parser)


def check_html(host, path, html, parser):
    st = 200
    plain = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html))
    # The served HTML writes the apostrophe as an entity in places, so "publisher's site" arrives
    # broken and the counter's third clause silently fails to match. Normalise before matching.
    plain = plain.replace('&#x27;', "'").replace('&rsquo;', "'").replace('&amp;', '&')
    rows = parser(html)
    mirrored = sum(1 for r in rows if r['mirrored'])
    not_mirrored = len(rows) - mirrored
    withheld = sum(1 for r in rows if r.get('kind') == 'changed')
    claims = [c for c in CLAIMS if c in plain]
    qualified = any(q in plain for q in QUALIFIERS)
    m = COUNTER.search(plain)
    counter = None
    if m:
        counter = {'documents': int(m.group(1)), 'verified': int(m.group(2)),
                   'open_on_publisher': int(m.group(3)) if m.group(3) else None,
                   'taken_down': int(m.group(4)) if m.group(4) else 0}
    problems = []
    # A header saying every document is served here, against rows that are not, is the 14 Dec bug.
    if claims and not_mirrored and not qualified:
        problems.append('%d of %d rows are not served from this site while the page claims "%s" '
                        'and does not say where a copy may not be served'
                        % (not_mirrored, len(rows), claims[0]))
    if counter and counter['documents'] != len(rows):
        problems.append('counter says %d documents, the page carries %d rows'
                        % (counter['documents'], len(rows)))
    # A row leaves this site for one of two reasons the page now counts separately: the publisher
    # does not allow a copy, or the document was taken down. Both are legitimate; the sum is what
    # has to match the rows that carry no copy of ours. 31 Dec 2026: one document moved from
    # verified to taken down, the counter gained "1 taken down", and the old rule - open alone
    # against not-mirrored - called a correct page contradictory.
    if counter and counter.get('open_on_publisher') is not None:
        taken_down = counter.get('taken_down') or 0
        accounted = counter['open_on_publisher'] + taken_down
        if accounted != not_mirrored:
            if taken_down:
                detail = ('counter accounts for %d rows not on this site (%d open on the '
                          "publisher's site, %d taken down)" % (accounted, counter['open_on_publisher'], taken_down))
            else:
                detail = ("counter says %d open on the publisher's site, no taken-down rows"
                          % counter['open_on_publisher'])
            def plural(n, one, many):
                return '%d %s' % (n, one if n == 1 else many)
            if not_mirrored > accounted:
                detail += '; %s not mirrored and unaccounted' % plural(not_mirrored - accounted, 'row is', 'rows are')
            else:
                detail += '; only %s not mirrored, %s more than the page carries' % (
                    plural(not_mirrored, 'row is', 'rows are'),
                    ('one row' if accounted - not_mirrored == 1 else '%d rows' % (accounted - not_mirrored)))
            problems.append(detail)
    return {'host': host, 'path': path, 'status': st, 'rows': len(rows), 'mirrored': mirrored,
            'not_mirrored': not_mirrored, 'withheld': withheld, 'claims': claims,
            'qualified': qualified, 'counter': counter,
            'verdict': 'CONTRADICTS' if problems else 'CONSISTENT', 'problems': problems}


def selftest():
    """Two fabricated pages, because a widened rule that cannot fail is not a rule.

    Page A is today's shape: one row open at the publisher, one taken down, two mirrored. It must
    pass. Page B is the case the widening must never let through: the counter says one taken down,
    and that document's copy is still on this site, so the rows carry a mirror the header says is
    gone. It must fail, and its message must name the category.
    """
    def card(own):
        link = '<a href="/documents/files/x.pdf">copy</a>' if own else '<a href="https://pub.example/x.pdf">publisher</a>'
        return '<article class="doc-card"><h3>A document</h3>%s</article>' % link

    def page(cards, counter):
        return ('<p>Most are mirrored here and served from this site, where the publisher does not '
                'allow a copy.</p><p>%s</p>%s' % (counter, ''.join(cards)))

    cases = [
        ('A today: 2 mirrored, 1 open, 1 taken down',
         page([card(True), card(True), card(False), card(False)],
              "4 documents · 2 verified · 1 open on the publisher's site · 1 taken down"),
         'CONSISTENT'),
        ('B taken-down document still mirrored',
         page([card(True), card(True), card(True), card(False)],
              "4 documents · 2 verified · 1 open on the publisher's site · 1 taken down"),
         'CONTRADICTS'),
        ('C no taken-down clause, one row open',
         page([card(True), card(True), card(False)],
              "3 documents · 2 verified · 1 open on the publisher's site"),
         'CONSISTENT'),
        ('D no taken-down clause, a row unaccounted',
         page([card(True), card(False), card(False)],
              "3 documents · 2 verified · 1 open on the publisher's site"),
         'CONTRADICTS'),
    ]
    bad = 0
    for name, html, want in cases:
        r = check_html('selftest', '/documents/', html, doc_cards)
        ok = r['verdict'] == want
        print('  %-4s %-44s %-11s (want %s)' % ('ok' if ok else 'FAIL', name, r['verdict'], want))
        for p in r['problems']:
            print('        - %s' % p)
        if not ok:
            bad = 1
    sys.exit(bad)


def main():
    if '--selftest' in sys.argv:
        selftest()
    results = [check(h, b, p, f) for h, b in HOSTS for p, f in (('/forms/', forms_rows), ('/documents/', doc_cards))]
    print('claimscheck: what the pages claim about what this site hosts, read %sZ'
          % time.strftime('%H:%M:%S', time.gmtime()))
    bad = 0
    for r in results:
        if r['verdict'] == 'NOT-RUN':
            print('  NOT-RUN %-10s %-12s status %s' % (r['host'], r['path'], r['status']))
            bad = 3
            continue
        print('  %-11s %-10s %-12s rows %d, served here %d, not %d%s, counter %s'
              % (r['verdict'], r['host'], r['path'], r['rows'], r['mirrored'], r['not_mirrored'],
                 ' (%d withheld, copy down)' % r['withheld'] if r.get('withheld') else '',
                 r['counter']))
        for p in r['problems']:
            print('      - %s' % p)
        if r['verdict'] == 'CONTRADICTS' and bad != 3:
            bad = 1
    sys.exit(bad)


if __name__ == '__main__':
    main()
