#!/usr/bin/env python3
"""Compare a loaded, rendered CV picker against the same host's jobs feed.

Input is JSON from the browser read in cvpicker-read.js, not a bundle. Run
--baseline for the old build only; inferred codes never produce a release pass.
Exit 0 pass, 1 failed comparison, 3 unverified input. Run --selftest first.
"""
import argparse
import collections
import json
import re
import sys
import unicodedata
from urllib.parse import urljoin

PREFERRED = 'SA AE QA KW BH OM JO LB GB EG NZ IE SG DE AU US'.split()
CV_URLS = {'https://nursegulf.pages.dev/cv/', 'https://apdullah111.github.io/nursegulf/cv/'}


def name_key(name):
    return ' '.join(unicodedata.normalize('NFKC', name).casefold().split())


def evaluate(w, baseline=False):
    cv = w['page']
    feed = w['feed']
    if cv not in CV_URLS or feed['url'] != urljoin(cv, '../jobs/manifest.json'):
        raise ValueError('the feed is not the observed page’s own jobs feed')
    if not w['ready'] or not w['entry'] or not feed['generated_at']:
        raise ValueError('picker readiness, served entry, or feed generation was not witnessed')
    by_code, by_name = {}, {}
    for c in feed['countries']:
        code, label = c['code'], name_key(c['name'])
        if not re.fullmatch('[A-Z]{2}', code) or not label:
            raise ValueError('invalid code or empty name in feed')
        if code in by_code or label in by_name:
            raise ValueError(f'duplicate code or country name in feed: {code}')
        by_code[code] = (label, c['posted'])
        by_name[label] = code
    expected = {c for c, (_, posted) in by_code.items() if posted}
    flags, unknown, codes = [], [], []
    for b in w['buttons']:
        label = name_key(b['name'])
        code = b.get('code')
        if not code:
            unknown.append(b['name'])
            if not baseline or label not in by_name:
                continue
            code = by_name[label]
        codes.append(code)
        if code in by_code and label != by_code[code][0]:
            flags.append(f'CODE-IDENTITY {b["name"]}: rendered {code}, feed name {by_code[code][0]}')
    if unknown and not baseline:
        raise ValueError('no code witness for rendered button(s): ' + ', '.join(unknown))
    seen = set(codes)
    for code in sorted(expected - seen):
        flags.append(f'MISSING-POSTED {code}')
    for code in sorted(seen - expected):
        flags.append(f'UNEXPECTED-CHIP {code}')
    for code, n in collections.Counter(codes).items():
        if n > 1:
            flags.append(f'DUPLICATE-CHIP {code} ({n})')
    wanted = [c for c in PREFERRED if c in expected]
    if codes[:len(wanted)] != wanted:
        flags.append(f'PREFERRED-ORDER expected prefix {" ".join(wanted)}, saw {" ".join(codes[:len(wanted)])}')
    return flags, codes


def selftest():
    cv = 'https://nursegulf.pages.dev/cv/'
    countries = [{'code': c, 'name': n, 'posted': True}
                 for c, n in [('SA', 'Saudi Arabia'), ('GB', 'United Kingdom'), ('IT', 'Italy')]]
    w = {'page': cv, 'entry': 'index-test.js', 'ready': True,
         'feed': {'url': urljoin(cv, '../jobs/manifest.json'), 'generated_at': 'fixture', 'countries': countries},
         'buttons': countries}
    cases = [('complete picker', countries, None),
             ('posted country omitted from picker, feed still contains it', countries[:-1], 'MISSING-POSTED IT'),
             ('new country inserted ahead of preferred group', countries[::-1], 'PREFERRED-ORDER'),
             ('label and code disagree', [*countries[:2], {'code': 'IT', 'name': 'India'}], 'CODE-IDENTITY'),
             ('duplicate rendered code', [*countries, countries[-1]], 'DUPLICATE-CHIP IT')]
    for label, buttons, required in cases:
        flags, _ = evaluate(dict(w, buttons=buttons))
        if (required is None and flags) or (required and not any(f.startswith(required) for f in flags)):
            print(f'SELFTEST FAIL {label}: {flags}')
            return 1
        print(f'OK {label}: {flags or "clean"}')
    try:
        evaluate(dict(w, buttons=[{'name': 'Saudi Arabia'}]))
    except ValueError as exc:
        if 'no code witness' not in str(exc):
            raise
    else:
        print('SELFTEST FAIL accepted a name as evidence of the code')
        return 1
    print('SELFTEST PASS')
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('file', nargs='?', default='-')
    p.add_argument('--baseline', action='store_true')
    p.add_argument('--selftest', action='store_true')
    a = p.parse_args()
    if a.selftest:
        return selftest()
    try:
        if a.file == '-':
            w = json.load(sys.stdin)
        else:
            with open(a.file) as f:
                w = json.load(f)
        flags, codes = evaluate(w, a.baseline)
    except (ValueError, KeyError, OSError, TypeError) as exc:
        print(f'UNVERIFIED: {exc}')
        return 3
    print(f'{w["page"]} | entry {w["entry"]} | feed {w["feed"]["generated_at"]}')
    print('Rendered codes: ' + ' '.join(codes))
    for flag in flags:
        print(flag)
    if a.baseline:
        print('BASELINE ONLY: labels may have been mapped to codes; no release verdict')
        return 3
    print('FAIL' if flags else 'PASS')
    return 1 if flags else 0


if __name__ == '__main__':
    sys.exit(main())
