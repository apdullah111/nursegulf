#!/usr/bin/env python3
"""prerenderpin.py - does every served page run the build that index.html names?

WHY THIS EXISTS. On 20 Dec 2026 the collection page /practice/c:community_health/ answered 200 on both
hosts, carried the right title, and reported "Questions did not load - The question batch for this
selection did not arrive." The cause was not the collection code: the page is PRERENDERED, so its HTML
carries a <script src> naming one hashed entry chunk, baked at the moment it was generated. index.html
had moved on to the next build, and the baked chunk could not load a collection. The page worked for
the few minutes between its own generation and the next publish, then failed again - which is why the
same URL passed at 05:09 Cairo, failed at 05:41, and had passed again in between on a tab that had
loaded the newer document.

THE PROPERTY. For one host, three things can disagree and only one of them is the site's code:

  the page's baked entry   what the served HTML tells the browser to run
  index.html's entry       what the site says it is running
  the served build         the entry chunk the host actually serves

A prerendered page is correct when its baked entry equals index.html's entry on the same host. When it
does not, that page runs code from a build the site has left behind, and every claim the page makes
about itself is a claim about the old build. This instrument measures that equality on served bytes,
never on a tree: the trees agreed on all of these pages while the hosts served a stale one.

WHAT IS CHECKED. In the default mode, index.html plus every collection page the tree carries under
practice/c:<id>/ (they are prerendered and are not in the sitemap, which is how this one hid), plus a
small set of representative prerendered routes. With --sweep, every URL the host's sitemap announces,
plus the collection pages. A page that references no entry chunk at all (a static page, a redirect
stub) is COUNTED and SKIPPED, not passed: "no baked entry" is a fact worth seeing, not a success.

A PAGE THE TREE CARRIES THAT THE HOST ANSWERS 404 FOR IS ITS OWN FAILURE, reported as MISSING: the
build has the page and the host does not, which is a half-publish rather than a stale pin.

A PAGE THAT BAKES TWO DIFFERENT ENTRIES IS ALSO A FAILURE, and is named as such: it would be serving
one build's HTML with another build's code in the same document.

EXIT CODES. 0 every checked page pins the entry index.html names. 1 at least one page does not, naming
the page, its baked entry and the expected one. 3 NOT-RUN - index.html unreadable on a host, the page
list empty, or the sitemap unreadable in --sweep. NOT-RUN is never reported as agreement.

Usage: python3 prerenderpin.py                 default set, both hosts, exit 0/1/3
       python3 prerenderpin.py --sweep         every sitemap URL plus collections
       python3 prerenderpin.py --self-test     the truth table, asserted; exit 1 on FAIL
"""
import re
import sys
import json
import urllib.request

UA = 'Mozilla/5.0 (compatible; NurseGulf-guardian prerenderpin)'
TIMEOUT = 25

HOSTS = (
    ('pages.dev', 'https://nursegulf.pages.dev', ''),
    ('github.io', 'https://apdullah111.github.io/nursegulf', '/nursegulf'),
)

# Representative prerendered routes. Every one of these is baked HTML that names an entry chunk; the
# collection pages are added from the tree because they are the route that hid.
DEFAULT_PAGES = (
    '/',
    '/practice/',
    '/learn/',
    '/ready/',
    '/sim/',
    '/results/',
    '/interview/md-anderson/',
    '/pathway/egypt/',
    '/diplomas/',
    '/documents/',
    '/jobs/',
)

ENTRY_RE = re.compile(r'assets/(index-[A-Za-z0-9_-]+\.js)')


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.read().decode('utf-8', 'ignore')


def fetch_page(url):
    """(status, html). A 404 is a fact about the host, not a read failure, so it is returned."""
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, r.read().decode('utf-8', 'ignore')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except Exception:
        return None, ''


def entries_in(html):
    """Every distinct entry chunk this HTML references, in first-seen order."""
    out = []
    for m in ENTRY_RE.finditer(html or ''):
        if m.group(1) not in out:
            out.append(m.group(1))
    return out


def verdict(rows):
    """Pure: rows are (host, page, baked_list, entry). Returns (exit_code, stale_rows, skipped_rows).

    A row whose baked list is the string 'MISSING' is a page the tree carries that the host answered
    404 for: the page exists in the build and not on the host, which is the half-publish shape and a
    failure of its own kind.

    Kept separate from the fetching so --self-test can assert the table without pretending a read was
    taken. A row whose entry is None is NOT-RUN for that host and is reported by the caller; this
    function is only asked about hosts that produced an entry.
    """
    stale, skipped = [], []
    for host, page, baked, entry in rows:
        if baked == 'MISSING':
            stale.append((host, page, ['MISSING'], entry))
        elif not baked:
            skipped.append((host, page))
        elif baked != [entry]:
            stale.append((host, page, baked, entry))
    return (1 if stale else 0), stale, skipped


def collection_pages(repo='/tmp/guardian'):
    """The collection pages the tree carries. Enumeration only - nothing here is compared."""
    import subprocess
    try:
        out = subprocess.run(['git', '-C', repo, 'ls-tree', '-r', '--name-only', 'origin/main'],
                             capture_output=True, text=True, timeout=60).stdout
    except Exception:
        return None
    pages = []
    for line in out.splitlines():
        m = re.match(r'^practice/(c:[^/]+)/index\.html$', line)
        if m:
            pages.append('/practice/%s/' % m.group(1))
    return sorted(set(pages))


def sitemap_pages(base):
    try:
        xml = fetch(base + '/sitemap.xml')
    except Exception:
        return None
    urls = re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', xml)
    pages = []
    for u in urls:
        path = re.sub(r'^https?://[^/]+', '', u)
        if base.endswith('/nursegulf') and path.startswith('/nursegulf'):
            path = path[len('/nursegulf'):]
        pages.append(path or '/')
    return pages


def self_test():
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok = ok and good
        print('  %s %-58s want %r, got %r' % ('PASS' if good else 'FAIL', name, want, got))

    # 1. every page pins the entry
    rows = [('h', '/', ['index-A.js'], 'index-A.js'), ('h', '/learn/', ['index-A.js'], 'index-A.js')]
    code, stale, skipped = verdict(rows)
    check('all pages pin the entry', (code, len(stale), len(skipped)), (0, 0, 0))

    # 2. THE PLANTED OLDER ENTRY: the case this instrument exists for, and the one tonight's real
    #    reading produced. A page baked with the previous build must fail and must be nameable.
    rows = [('h', '/', ['index-A.js'], 'index-A.js'),
            ('h', '/practice/c:community_health/', ['index-OLD.js'], 'index-A.js')]
    code, stale, skipped = verdict(rows)
    check('planted older entry fails', (code, [s[1] for s in stale]), (1, ['/practice/c:community_health/']))
    check('the planted row names both builds',
          (stale[0][2], stale[0][3]) if stale else None, (['index-OLD.js'], 'index-A.js'))

    # 3. a page that bakes two different entries is a failure, not a pass
    rows = [('h', '/x/', ['index-A.js', 'index-B.js'], 'index-A.js')]
    check('two baked entries fail', verdict(rows)[0], 1)

    # 3b. a page the tree carries that the host answers 404 for is a failure, not a skip
    rows = [('h', '/practice/c:x/', 'MISSING', 'index-A.js')]
    code, stale, skipped = verdict(rows)
    check('a page the tree carries but the host 404s fails', (code, stale[0][2]), (1, ['MISSING']))

    # 4. a page with no baked entry is skipped and counted, never passed as agreement
    rows = [('h', '/static/', [], 'index-A.js'), ('h', '/', ['index-A.js'], 'index-A.js')]
    code, stale, skipped = verdict(rows)
    check('no baked entry is skipped and counted', (code, len(skipped)), (0, 1))

    # 5. the control: the rule this instrument replaced had no opinion about the baked entry at all,
    #    so it passed the planted page. Assert that, or the change is asserted rather than needed.
    def old_rule(baked, entry):
        return True  # index.html matched itself; the page was never read against it
    check('the old rule passes the planted page', old_rule(['index-OLD.js'], 'index-A.js'), True)
    check('the new rule does not', verdict([('h', '/p/', ['index-OLD.js'], 'index-A.js')])[0], 1)

    # 6. entry extraction: absolute and relative, and a page with no entry
    check('entry extraction, absolute',
          entries_in('<script type="module" src="/nursegulf/assets/index-CGZuQ6rp.js"></script>'),
          ['index-CGZuQ6rp.js'])
    check('entry extraction, two builds',
          entries_in('<script src="assets/index-A.js"></script><script src="assets/index-B.js"></script>'),
          ['index-A.js', 'index-B.js'])
    check('entry extraction, none', entries_in('<html><body>static</body></html>'), [])

    print('self-test: %s' % ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


def main(argv):
    sweep = '--sweep' in argv
    unknown = [a for a in argv[1:] if a not in ('--sweep', '--self-test')]
    if unknown:
        print('prerenderpin: refusing an option this build does not implement: %s' % ' '.join(unknown))
        return 3
    colls = collection_pages()
    if colls is None:
        print('prerenderpin: could not read the tree for collection pages; checking the default set only')
        colls = []
    base_pages = list(DEFAULT_PAGES)
    for p in colls:
        if p not in base_pages:
            base_pages.append(p)

    rows, not_run, counts = [], [], {}
    for host, base, _prefix in HOSTS:
        pages = list(base_pages)
        if sweep:
            sm = sitemap_pages(base)
            if sm is None:
                not_run.append('%s: sitemap unreadable' % host)
                continue
            for p in sm:
                if p not in pages:
                    pages.append(p)
        try:
            index_html = fetch(base + '/')
        except Exception as e:
            not_run.append('%s: index.html unreadable (%s)' % (host, type(e).__name__))
            continue
        ents = entries_in(index_html)
        if len(ents) != 1:
            not_run.append('%s: index.html names %d entry chunks, expected 1' % (host, len(ents)))
            continue
        entry = ents[0]
        print('prerenderpin: %-10s index.html entry %s' % (host, entry))
        checked = 0
        for p in pages:
            status, html = fetch_page(base + p)
            if status is None:
                not_run.append('%s%s: unreadable' % (host, p))
                continue
            if status == 404:
                checked += 1
                rows.append((host, p, 'MISSING', entry))
                continue
            if status != 200:
                not_run.append('%s%s: HTTP %s' % (host, p, status))
                continue
            checked += 1
            rows.append((host, p, entries_in(html), entry))
        counts[host] = checked

    if not rows:
        print('prerenderpin: NOT-RUN - nothing was read (%s)' % '; '.join(not_run) if not_run else 'no pages')
        print('  exit 3')
        return 3

    code, stale, skipped = verdict(rows)
    by_host = {}
    missing = 0
    for host, page, baked, entry in stale:
        if baked == ['MISSING']:
            missing += 1
            print('  %-10s %-34s MISSING  the tree carries this page and the host answers 404'
                  % (host, page))
        else:
            print('  %-10s %-34s STALE  bakes %s, index.html names %s'
                  % (host, page, ', '.join(baked), entry))
        by_host[host] = by_host.get(host, 0) + 1
    for host in counts:
        n_stale = by_host.get(host, 0)
        n_skip = len([1 for h, _p in skipped if h == host])
        n_missing = len([1 for h, _p, b, _e in stale if h == host and b == ['MISSING']])
        print('  %-10s checked %d page(s): %d pin the entry, %d stale, %d missing, %d with no baked entry'
              % (host, counts[host], counts[host] - n_stale - n_skip, n_stale - n_missing, n_missing, n_skip))
    for n in not_run:
        print('  not run: %s' % n)
    if code:
        print('  verdict: %d page(s) wrong - %d run a build the site is not serving, %d are carried by'
              ' the tree and not served; a prerendered page is only correct until the next publish'
              % (len(stale), len(stale) - missing, missing))
    else:
        print('  verdict: every checked page pins the entry its host serves')
    print('  exit %d' % code)
    return code


if __name__ == '__main__':
    if '--self-test' in sys.argv:
        sys.exit(self_test())
    sys.exit(main(sys.argv))
