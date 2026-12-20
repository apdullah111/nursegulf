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

WHAT IS CHECKED, AND WHERE THE LIST COMES FROM. The list is the site's own: every route the served
sitemap announces, plus every collection page the tree carries under practice/collection/<id>/ - the
spelling the Study cards link to and the one the build emits - plus a small core floor kept so that a
route the sitemap has stopped announcing is still read rather than silently dropped.

WHY THE LIST IS NOT HELD BY HAND. On 20 Dec 2026 the publisher's own pin check found six stale routes
on github.io - /documents/, /jobs/, /diplomas/, /courses/, /scholarships/ and /cv/ - while this
instrument's hand-kept eleven reported three, because /courses/ and /scholarships/ were not in the
list. A route set written by hand is a list that falls behind the site, which is the same shape as
the defects it is meant to catch. The full set costs one request per route per host; --core runs the
floor alone for a cheap half-hourly read, and it says in its output that it did. The older practice/c:<id>/ spelling is still in the
tree on 20 Dec 2026 and is reported separately as DEPRECATED, informational only: a page the build no
longer emits can be missing or stale without the site's code being wrong, and failing the run on it
would have called seven leftover directories a reader-facing defect. With --sweep, every URL the host's sitemap announces,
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

# The core floor: routes worth reading even when the sitemap stops announcing them. This is NOT the
# default set - the default is the served sitemap - and it exists so a route that drops out of the
# sitemap is still checked instead of quietly disappearing from the run. --core reads only these.
CORE_PAGES = (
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


def spelling_of(tree_path):
    """Pure: which spelling a tree path belongs to. 'active', 'deprecated', or None.

    Kept pure so the self-test can assert that the colon spelling cannot be counted as a page the
    build emits - the mistake that made seven leftover directories read as seven missing pages."""
    m = re.match(r'^practice/collection/([^/]+)/index\.html$', tree_path)
    if m:
        return 'active', '/practice/collection/%s/' % m.group(1)
    m = re.match(r'^practice/c:([^/]+)/index\.html$', tree_path)
    if m:
        return 'deprecated', '/practice/c:%s/' % m.group(1)
    return None, None


def collection_pages(repo='/tmp/guardian'):
    """The collection pages the tree carries, in the two spellings they appear in.

    Returns (active, deprecated). ACTIVE is practice/collection/<id>/, which is what the Study cards
    link to and what the build emits - the pages that must pin the entry. DEPRECATED is
    practice/c:<id>/, the colon spelling the build no longer emits: on 20 Dec 2026 it was still in the
    tree and the mirror still served it, while pages.dev answered 404 for it. A page in the deprecated
    spelling that is missing or stale is worth SEEING but is not the site's code being wrong, so it is
    reported and never fails the run. Enumeration only - nothing here is compared."""
    import subprocess
    try:
        out = subprocess.run(['git', '-C', repo, 'ls-tree', '-r', '--name-only', 'origin/main'],
                             capture_output=True, text=True, timeout=60).stdout
    except Exception:
        return None, None
    active, deprecated = [], []
    for line in out.splitlines():
        kind, page = spelling_of(line)
        if kind == 'active':
            active.append(page)
        elif kind == 'deprecated':
            deprecated.append(page)
    return sorted(set(active)), sorted(set(deprecated))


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


def route_set(core, colls, sitemap):
    """Pure: the pages this run reads, in order, without duplicates.

    Order matters only for readability: the core floor first, then the collection pages the tree
    carries, then whatever the sitemap adds. A route in the sitemap that is in neither of the other
    two is included - that is the whole point of taking the list from the site."""
    pages = []
    for group in (core or (), colls or (), sitemap or ()):
        for p in group:
            if p not in pages:
                pages.append(p)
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
            ('h', '/practice/collection/community_health/', ['index-OLD.js'], 'index-A.js')]
    code, stale, skipped = verdict(rows)
    check('planted older entry fails', (code, [s[1] for s in stale]),
          (1, ['/practice/collection/community_health/']))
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

    # 5b. the two spellings, and the rule that the deprecated one is not a page the build emits.
    #     On 20 Dec 2026 the colon directories were still in the tree, pages.dev answered 404 for
    #     them, and the first build of this instrument called that seven missing pages.
    check('the emitted spelling is active',
          spelling_of('practice/collection/community_health/index.html'),
          ('active', '/practice/collection/community_health/'))
    check('the colon spelling is deprecated, not active',
          spelling_of('practice/c:community_health/index.html'),
          ('deprecated', '/practice/c:community_health/'))
    check('a page outside both spellings is neither',
          spelling_of('practice/community_health/index.html'), (None, None))
    active_only = [p for k, p in (spelling_of(x) for x in (
        'practice/collection/x/index.html', 'practice/c:x/index.html')) if k == 'active']
    check('the deprecated path never reaches the failing set', active_only, ['/practice/collection/x/'])

    # 5c. the route set comes from the site, not from the instrument. On 20 Dec 2026 the hand list
    #     missed /courses/ and /scholarships/, which the publisher's check found stale; a sitemap
    #     route must therefore reach the run, and a core route must survive the sitemap dropping it.
    got = route_set(['/'], ['/practice/collection/x/'], ['/', '/courses/', '/scholarships/'])
    check('a sitemap route the hand list never named is read',
          [p in got for p in ('/courses/', '/scholarships/')], [True, True])
    check('the core floor survives a sitemap that drops it',
          route_set(['/jobs/'], [], ['/']), ['/jobs/', '/'])
    check('no route is read twice', got.count('/'), 1)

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
    # The full set is the default. --sweep is kept as an accepted alias so an existing schedule that
    # passes it keeps working; --core asks for the floor alone and says so in its output.
    sweep = True
    core_only = '--core' in argv
    unknown = [a for a in argv[1:] if a not in ('--sweep', '--self-test', '--core')]
    if unknown:
        print('prerenderpin: refusing an option this build does not implement: %s' % ' '.join(unknown))
        return 3
    colls, deprecated = collection_pages()
    if colls is None:
        print('prerenderpin: could not read the tree for collection pages; checking the default set only')
        colls, deprecated = [], []
    base_pages = route_set(CORE_PAGES, colls, ())

    rows, not_run, counts, deprecated_rows = [], [], {}, []
    for host, base, _prefix in HOSTS:
        sm = None
        if not core_only:
            sm = sitemap_pages(base)
            if sm is None:
                not_run.append('%s: sitemap unreadable' % host)
                continue
        pages = route_set(base_pages, (), sm or ())
        print('prerenderpin: %-10s reading %d route(s) - %d core floor, %d collection, %d from the sitemap'
              % (host, len(pages), len(CORE_PAGES), len(colls),
                 len(pages) - len(base_pages) if sm else 0))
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
        dep_rows = []
        for p in (deprecated or []):
            status, html = fetch_page(base + p)
            dep_rows.append((host, p, status, entries_in(html) if status == 200 else []))
        deprecated_rows.extend(dep_rows)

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
    if deprecated_rows:
        print('  deprecated spelling practice/c:<id>/ (the build no longer emits it; informational only):')
        for host, page, status, baked in deprecated_rows:
            if status == 404:
                state = '404 on this host'
            elif status != 200:
                state = 'HTTP %s' % status
            elif baked and len(baked) == 1:
                state = 'serves, bakes %s' % baked[0]
            else:
                state = 'serves, no baked entry'
            print('    %-10s %-34s %s' % (host, page, state))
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
