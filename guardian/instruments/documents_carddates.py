#!/usr/bin/env python3
"""documents card-date watch (proposal).

Checks the per-card "Checked" dates on /documents/ against documents/manifest.json, which is the
data the page renders from.

Three tests:
  A. SWEEP-AGE    manifest probe_at must be no more than 360 min old (the promise the page makes).
  B. CARD-JOIN    a card that prints a Checked date must print that manifest row's own
                  last_verified. Printing nothing is always allowed: a blank claims nothing.
                  A card printing a date its row does not carry is a FALSE-CLAIM.
  C. NEWEST-DATE  the newest printed date must equal date(probe_at) UTC, or the previous day when
                  probe_at falls within 60 min after 00:00Z (a sweep that straddled midnight).

The printed-date census is reported next to the manifest's own distribution, so a fix can be
checked against it: the two must be equal.

WHAT THIS CANNOT SEE. It compares the page to the data the page renders from, so it cannot see
wrong data behind a truthful page. On 17 December every card printed exactly what its manifest row
said and this check passed, while the manifest itself stamped nine link rows with the build's own
date and one of them had not been reached by the sweep at all. That fault is only visible at the
moment the data is written, which is why documents/build.py carries an assertion that a row may
not hold this sweep's date unless the probe reached it. Do not read a PASS here as "the dates are
true"; read it as "the page did not invent a date its data does not carry".

Exit 0 clean, 1 divergence, 2 not-run.
Usage: documents_carddates.py [--base URL] [--fixture DIR]
"""
import sys, os, json, re, datetime, urllib.request, collections

MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
MONTHS = {m: i + 1 for i, m in enumerate(MONTH_NAMES)}
PROMISE_MIN = 360


def get(url):
    req = urllib.request.Request(url, headers={
        'User-Agent': 'nursegulf-guardian', 'Cache-Control': 'no-cache', 'Pragma': 'no-cache'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def parse_day(text):
    m = re.match(r'\s*(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})\s*$', text or '')
    if not m:
        return None
    return datetime.date(int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)))


def cards(html):
    out = []
    for cid, body in re.findall(r'<article class="doc-card" id="([^"]+)"(.*?)</article>', html, re.S):
        mirror = re.search(r'href="[^"]*/documents/files/([0-9a-f]+)\.pdf"', body)
        checked = re.search(r'<dt>Checked</dt><dd>([^<]*)</dd>', body)
        src = re.search(r'<dt>Source</dt><dd><a href="([^"]+)"', body)
        out.append({'id': cid,
                    'file': mirror.group(1) if mirror else None,
                    'checked': (checked.group(1) if checked else '').strip(),
                    'source': src.group(1) if src else None})
    return out


def run(label, html, manifest):
    rows_manifest = manifest.get('documents') or []
    byfile = {}
    byurl = {}
    for e in rows_manifest:
        dl = (e.get('download') or '').replace('files/', '').replace('.pdf', '')
        if dl:
            byfile[dl] = e
        if e.get('url'):
            byurl[e['url']] = e
    now = datetime.datetime.now(datetime.timezone.utc)
    pat = manifest.get('probe_at') or manifest.get('generated_at')
    pat_dt = datetime.datetime.fromisoformat(pat.replace('Z', '+00:00')) if pat else None
    age = (now - pat_dt).total_seconds() / 60 if pat_dt else None

    cs = cards(html)
    printed_census = collections.Counter(c['checked'] or '(none)' for c in cs)
    manifest_census = collections.Counter()
    for e in rows_manifest:
        lv = str(e.get('last_verified'))[:10]
        if lv in ('None', ''):
            manifest_census['(none)'] += 1
        else:
            d = datetime.date.fromisoformat(lv)
            manifest_census['%02d %s %d' % (d.day, MONTH_NAMES[d.month - 1], d.year)] += 1

    false_claims, unmatched = [], []
    for c in cs:
        row = byfile.get(c['file']) if c['file'] else byurl.get(c['source'])
        own = str(row.get('last_verified'))[:10] if row else None
        printed = parse_day(c['checked'])
        printed_s = printed.isoformat() if printed else None
        if row is None:
            unmatched.append(c['id'])
        elif printed_s is None:
            continue                                   # blank claims nothing
        elif own in ('None', ''):
            false_claims.append((c['id'], printed_s, own))
        elif printed_s != own:
            false_claims.append((c['id'], printed_s, own))

    newest = max([parse_day(c['checked']) for c in cs if parse_day(c['checked'])], default=None)
    fail = []
    if age is None:
        fail.append('SWEEP-AGE: manifest carries no probe_at')
    elif age > PROMISE_MIN:
        fail.append('SWEEP-AGE: probe_at %s is %.0f min old, past the %d-min promise'
                    % (pat, age, PROMISE_MIN))
    if false_claims:
        fail.append('CARD-JOIN: %d card(s) print a date their manifest row does not carry'
                    % len(false_claims))
    if unmatched:
        fail.append('CARD-JOIN: %d card(s) matched no manifest row' % len(unmatched))
    if newest and pat_dt:
        allowed = {pat_dt.date()}
        if pat_dt.hour == 0 and pat_dt.minute <= 60:
            allowed.add(pat_dt.date() - datetime.timedelta(days=1))
        if newest not in allowed:
            fail.append('NEWEST-DATE: newest printed %s, sweep date %s'
                        % (newest.isoformat(), pat_dt.date().isoformat()))
    if printed_census != manifest_census:
        fail.append('CENSUS: printed %s != manifest %s'
                    % (dict(printed_census.most_common()), dict(manifest_census.most_common())))

    print('documents card-date watch, %s, read %s' % (label, now.strftime('%Y-%m-%dT%H:%M:%SZ')))
    print('  cards %d | manifest rows %d | probe_at %s (%.0f min old)'
          % (len(cs), len(rows_manifest), pat, age if age is not None else -1))
    print('  printed census : %s' % dict(printed_census.most_common()))
    print('  manifest census: %s' % dict(manifest_census.most_common()))
    for cid, printed, own in false_claims:
        print('    FALSE-CLAIM %-46s printed=%-12s own=%-10s' % (cid[:46], printed, own))
    for cid in unmatched:
        print('    UNMATCHED   %s' % cid[:46])
    if fail:
        for f in fail:
            print('  FAIL ' + f)
        return 1
    print('  PASS: printed dates match the manifest row for row, newest matches the sweep, '
          'sweep inside the promise')
    return 0


if __name__ == '__main__':
    args = sys.argv[1:]
    base, fixture = 'https://nursegulf.pages.dev', None
    for i, a in enumerate(args):
        if a == '--base':
            base = args[i + 1]
        if a == '--fixture':
            fixture = args[i + 1]
    if fixture:
        html = open(os.path.join(fixture, 'documents.html'), encoding='utf-8', errors='replace').read()
        man = json.load(open(os.path.join(fixture, 'manifest.json'), encoding='utf-8'))
        sys.exit(run('fixture:' + fixture, html, man))
    html = get(base + '/documents/')
    man = json.loads(get(base + '/documents/manifest.json?cb=%d'
                         % int(datetime.datetime.now().timestamp())))
    sys.exit(run(base, html, man))
