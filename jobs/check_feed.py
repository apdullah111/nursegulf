#!/usr/bin/env python3
"""Refuse to publish a feed whose country files and index disagree, or that carries a
board we excluded on its terms.

The defect this exists for (2026-12-09): jobs/index.json on main was the 10:30 generation
with the permitted counts, while jobs/countries/*.json were still the 8 Dec pre-exclusion
generation - GB 759 rows from NHS Jobs, SG 2,125 from MyCareersFuture - because the publish
commit carried the index and not the country files. An index and the files it indexes
published from two generations is the whole defect, and nothing noticed it for a day.

    python3 jobs/check_feed.py            # checks jobs/ next to this file
    python3 jobs/check_feed.py --base DIR
"""
import json, os, re, sys, urllib.parse

def load(p):
    with open(p) as f:
        return json.load(f)

def host_of(u):
    try:
        return (urllib.parse.urlsplit(u or '').hostname or '').lower()
    except Exception:
        return ''

# The advert's own identity, with the parameters a board adds for its own search stripped off. This
# repeats the rule the jobs page applies before it groups requisitions, deliberately: the point of the
# check below is to compare the feed against the page's own arithmetic, not against itself.
_TRACKING_PARAM = re.compile(r'^(utm_.*|career_page_search|ref|src|gclid|fbclid|mc_cid|mc_eid|page|lang|source|_gl)$', re.I)

def advert_key(url):
    try:
        u = urllib.parse.urlsplit(url or '')
        q = urllib.parse.parse_qsl(u.query, keep_blank_values=True)
        jn = dict(q).get('in_jnCounter')
        if jn:
            return 'jn:' + jn
        q = sorted((k, v) for k, v in q if not _TRACKING_PARAM.match(k))
        return urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, urllib.parse.urlencode(q), ''))
    except Exception:
        return (url or '').split('?')[0]

def check_openable(base):
    """The number a country prints must equal the number of postings a reader can open.

    The page prints the row count and renders one card per advert, carrying every requisition of
    that advert, so the two numbers agree only when no two rows are the same advert and every row
    has a link. On 2026-12-16 Saudi Arabia printed 24 vacancies and opened 21 links, Lebanon 4 and
    1, Italy 28 and 1, because the page's canonicaliser stripped the query that named the advert;
    Germany printed 565 against 541 because the feed carried the same advert twice. A row that
    cannot be opened is a row the count must not include, so this fails rather than tolerating it.
    """
    errs = []
    ip = os.path.join(base, 'index.json')
    if not os.path.exists(ip):
        return ['no index.json in ' + base]
    for c in load(ip).get('countries', []):
        code = c.get('code')
        fp = os.path.join(base, 'countries', f'{code}.json')
        if not os.path.exists(fp):
            continue
        jobs = load(fp).get('jobs', [])
        rows = len(jobs)
        nolink = [j.get('id') or j.get('title') for j in jobs
                  if not re.match(r'^https?://', str(j.get('url') or ''))]
        seen = {}
        for j in jobs:
            seen.setdefault(advert_key(j.get('url')), []).append(j)
        dup = {k: v for k, v in seen.items() if len(v) > 1}
        if nolink:
            errs.append('%s: prints %d vacancies but %d row(s) carry no openable link (%s)'
                        % (code, rows, len(nolink), ', '.join(str(x) for x in nolink[:3])))
        if dup:
            k = next(iter(dup))
            v = dup[k]
            errs.append('%s: prints %d vacancies but holds %d distinct adverts - %d row(s) repeat an '
                        'advert already in the file (e.g. %s and %s)'
                        % (code, rows, len(seen), sum(len(x) for x in dup.values()),
                           v[0].get('id'), v[1].get('id')))
    return errs

def check(base):
    errs = []
    ip = os.path.join(base, 'index.json')
    if not os.path.exists(ip):
        return [f'no index.json in {base}']
    idx = load(ip)
    gen = idx.get('generated_at')
    for c in idx.get('countries', []):
        code, count = c.get('code'), c.get('count')
        fp = os.path.join(base, 'countries', f'{code}.json')
        if not os.path.exists(fp):
            errs.append(f'{code}: index lists {count} rows but countries/{code}.json does not exist')
            continue
        cf = load(fp)
        cgen = cf.get('generated_at')
        if cgen != gen:
            errs.append(f'{code}: country file generated {cgen} but index generated {gen} (two generations published together)')
        ccount = cf.get('count', len(cf.get('jobs', [])))
        if ccount != count:
            errs.append(f'{code}: index says {count} rows, country file says {ccount}')
        if len(cf.get('jobs', [])) != ccount:
            errs.append(f'{code}: country file count {ccount} but it holds {len(cf.get("jobs", []))} jobs')
    # A total that is not the sum of its parts is a bug waiting for the day someone renders the
    # total instead of the rows (2026-12-12: a carry rewrote the demonstrator file's jobs array and
    # left country_counts at 34 while the file held 30 rows and no German row at all).
    total = sum(c.get('count') or 0 for c in idx.get('countries', []))
    mp = os.path.join(base, 'manifest.json')
    if os.path.exists(mp):
        mt = load(mp).get('total')
        if isinstance(mt, int) and mt != total:
            errs.append(f'manifest says {mt} rows but the country counts sum to {total}')
    dp = os.path.join(base, 'demonstrator', 'index.json')
    if os.path.exists(dp):
        dem = load(dp)
        jobs = dem.get('jobs') or []
        dc = dem.get('count')
        cc = dem.get('country_counts') or {}
        ccsum = sum(cc.values())
        if dc != len(jobs):
            errs.append(f'demonstrator: count says {dc} but the file holds {len(jobs)} jobs')
        if cc and ccsum != len(jobs):
            errs.append(f'demonstrator: country_counts sum to {ccsum} but the file holds {len(jobs)} jobs'
                        f' ({sorted(set(cc) - {j.get("country") for j in jobs})} carry a count with no rows)')
    return errs

def check_terms(base):
    errs = []
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import build as B
        hosts = tuple(h.lower() for h in getattr(B, 'EXCLUDED_HOSTS', ()))
        sources = {s.lower() for s in getattr(B, 'EXCLUDED_SOURCES', ())}
    except Exception as e:
        return [f'could not load the exclusion lists from build.py: {e}']
    d = os.path.join(base, 'countries')
    if not os.path.isdir(d):
        return errs
    for fn in sorted(os.listdir(d)):
        if not fn.endswith('.json'):
            continue
        cf = load(os.path.join(d, fn))
        bad = []
        for j in cf.get('jobs', []):
            h = host_of(j.get('url'))
            if h and hosts and any(h == x or h.endswith('.' + x) for x in hosts):
                bad.append((h, j.get('id')))
            elif (j.get('source') or '').lower() in sources:
                bad.append((j.get('source'), j.get('id')))
        if bad:
            ex = ', '.join(f'{h} {i}' for h, i in bad[:3])
            errs.append(f'{fn}: {len(bad)} row(s) from a board excluded on its terms ({ex})')
    return errs

def tree_sha(base):
    """A hash of the exact bytes this check just read (owner, 2026-12-11).

    The gate used to be satisfiable by an old tree: build.py ran it against the repo copy, which a
    person had to refresh first, so a run that forgot to refresh validated yesterday's consistent
    files and passed. An inconsistent index reached github.io that way. A check that names the tree
    it checked can be compared with the tree being pushed, so the two cannot be different objects.
    """
    import hashlib, glob
    h = hashlib.sha256()
    names = ['index.json', 'manifest.json'] + ['countries/' + os.path.basename(f)
                                               for f in sorted(glob.glob(os.path.join(base, 'countries', '*.json')))]
    for n in names:
        try:
            h.update(n.encode())
            h.update(open(os.path.join(base, n), 'rb').read())
        except Exception:
            h.update(n.encode() + b'missing')
    return h.hexdigest()


def main(argv):
    base = os.path.dirname(os.path.abspath(__file__))
    if '--base' in argv:
        base = argv[argv.index('--base') + 1]
    expect = None
    if '--expect-sha' in argv:
        expect = argv[argv.index('--expect-sha') + 1]
    errs = check(base) + check_terms(base) + check_openable(base)
    if errs:
        print('feed check FAILED:', file=sys.stderr)
        for e in errs:
            print('  ' + e, file=sys.stderr)
        return 1
    sha = tree_sha(base)
    if expect and sha != expect:
        print('feed check FAILED: this check read a different tree from the one being pushed', file=sys.stderr)
        print('  checked %s, expected %s' % (sha, expect), file=sys.stderr)
        return 1
    print('feed check ok: index and country files are one generation, no excluded board in the tree, every printed vacancy openable tree_sha256=%s' % sha)
    return 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
