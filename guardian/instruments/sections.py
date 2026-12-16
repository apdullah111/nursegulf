#!/usr/bin/env python3
"""Every page that exists as a page, on both hosts, so a 404 on a real page cannot sit unprobed.

Written after /bank/ and /linkhealth/ looked like pages missing from pages.dev. They are not
pages on either host: github.io's static server resolves a directory to index.json (so /bank/
answers 200 with application/json) and Jekyll renders linkhealth/README.md as a directory
index because main carries no .nojekyll, while Cloudflare Pages only looks for index.html and
answers 404. Neither path has ever had an index.html, and no built page links to either.

So this instrument separates three things that look alike from a status code alone:
  PAGE      a route that exists as a page in the built tree - must be 200 on BOTH hosts
  DATA      a directory of data, not a page - expected to answer differently per host
  GATED     a route that answers without being 200 on both (sign-in, checkout, admin)
Only a PAGE that is not 200 on both hosts is a failure. DATA and GATED are listed, not alarmed,
so the check stays honest without crying wolf.

Usage: python3 sections.py [--json]
Exit: 0 when every PAGE is 200 on both hosts, 1 otherwise.
"""
import json
import subprocess
import sys

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))

PAGES = [
    '', 'about/', 'books/', 'cases/', 'courses/', 'credits/', 'cv/', 'diplomas/',
    'documents/', 'drugs/', 'events/', 'exam/', 'forms/', 'interview/', 'jobs/', 'learn/',
    'mistakes/', 'mock/', 'pathways/', 'plan/', 'practice/', 'privacy/', 'ready/',
    'results/', 'scholarships/', 'sim/', 'study/',
]

DATA = ['bank/', 'linkhealth/', 'docs/', 'models/', 'pathway/', 'photos/', 'intro/']

GATED = ['admin/', 'auth/', 'pay/', 'progress/', 'redeem/']


def probe(url):
    r = subprocess.run(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}|%{content_type}|%{size_download}',
                        '--max-time', '25', url], capture_output=True, text=True)
    parts = r.stdout.strip().split('|')
    if len(parts) != 3:
        return '000', '-', 0
    return parts[0], parts[1].split(';')[0], int(parts[2])


def rows_for(routes, kind):
    out = []
    for route in routes:
        cells = {host: probe(f'{base}/{route}') for host, base in HOSTS}
        a, b = cells['pages.dev'], cells['github.io']
        if kind == 'PAGE':
            verdict = 'OK' if a[0] == '200' and b[0] == '200' else 'FAIL'
        elif kind == 'DATA':
            verdict = 'DATA'
        else:
            verdict = 'GATED' if not (a[0] == '200' and b[0] == '200') else 'OK'
        out.append(dict(route='/' + route, kind=kind, pages_dev=a, github_io=b, verdict=verdict))
    return out


def main():
    rows = rows_for(PAGES, 'PAGE') + rows_for(DATA, 'DATA') + rows_for(GATED, 'GATED')
    if '--json' in sys.argv:
        print(json.dumps(rows, indent=1))
        return 0

    failed = [r for r in rows if r['verdict'] == 'FAIL']
    for r in rows:
        if r['verdict'] == 'OK':
            continue
        print(f"  {r['verdict']:6s} {r['route']:16s} pages.dev={r['pages_dev'][0]} {r['pages_dev'][1]} {r['pages_dev'][2]}B"
              f"  github.io={r['github_io'][0]} {r['github_io'][1]} {r['github_io'][2]}B")
    ok = sum(1 for r in rows if r['verdict'] == 'OK' and r['kind'] == 'PAGE')
    print(f"sections: {ok} of {len(PAGES)} pages 200 on both hosts | "
          f"{len(failed)} page(s) failing | {len(DATA)} data dirs, {len(GATED)} gated routes listed above")
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
