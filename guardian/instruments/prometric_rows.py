#!/usr/bin/env python3
"""The four Prometric rows on /forms/, read row by row rather than from page text.

Why this exists: on 16 December 2026 a per-row read was attempted by finding the file name in the
page and printing the text around it. The rows are <tr class="fg-row ..."> cells, and the page holds
one big <li> segment, so every "row" reading was really the whole page's text - the status word
matched somewhere on the page, not in that row. A count of a name is not a count of a value, and a
sample of a container is not a fact about the container. This parses the row that owns the file.

A row reads one of:
  OK            row class carries fg-ok, the verified cell prints a date, and the sha256 the row
                declares matches the bytes its own download serves
  UNVERIFIED    the row says it could not re-check (the shape that must never be taken down)
  OTHER:<cls>   anything else, printed with its class so it is never silently a pass

Usage: python3 prometric_rows.py [--json]
Exit: 0 when every row on both hosts is OK, 1 otherwise.
"""
import hashlib
import json
import re
import sys
import urllib.parse
import urllib.request

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
FILES = ['SCFHS_Application_Form.pdf', 'ImportantTestDayChecklist.pdf',
         '2022-02/SCFHS_FAQ.pdf', 'SCHSMinimumQualifications.pdf']
UA = {'User-Agent': 'guardian'}


def rows(base):
    req = urllib.request.Request(base + '/forms/', headers=UA)
    page = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')
    out = {}
    for chunk in page.split('<tr class="fg-row')[1:]:
        row = '<tr class="fg-row' + chunk.split('</tr>')[0]
        cls = re.match(r'<tr class="([^"]*)"', row)
        cls = cls.group(1) if cls else ''
        off = re.search(r'href="(https://www\.prometric\.com/files/[^"]+)"', row)
        if not off:
            continue
        name = off.group(1).rsplit('/files/', 1)[1]
        ver = re.search(r'class="fg-ver">([^<]*)<', row)
        dl = re.search(r'class="fg-dl" href="([^"]+)"', row)
        sha = re.search(r'sha256 ([0-9a-f]{8,})', row)
        cell = re.sub(r'<[^>]+>', ' ', row)
        cell = re.sub(r'\s+', ' ', cell).strip()
        # The refusal sentence is checked first, and a pass needs a date in the verified cell rather
        # than just a class: a row that says it could not re-check while still carrying fg-ok is the
        # case a class-only guard swallows, and it is the case that took four real rows down on 14 Dec.
        date_like = bool(re.match(r'\d{1,2} \w{3} \d{4}$', (ver.group(1).strip() if ver else '')))
        if 'could not re-check' in cell.lower():
            state = 'UNVERIFIED'
        elif 'fg-ok' in cls and date_like:
            state = 'OK'
        else:
            state = 'OTHER:%s' % (cls or 'no-class')
        out[name] = dict(state=state, row_class=cls, verified=ver.group(1).strip() if ver else '',
                         download=dl.group(1) if dl else '', sha=sha.group(1) if sha else '')
    return out


def verify(base, row):
    """Fetch what the row links to and hash it. A sha256 printed on the page is the publisher's claim;
    the bytes behind the download are the observation, and only they can settle whether the row's hash
    is true. Until 17 Dec 2026 this instrument printed those four hashes and never checked one."""
    href = row.get('download') or ''
    if not href:
        return 'no download link on the row'
    # the row's href is relative to the page it sits on (../documents/files/...), so resolve it
    # against /forms/ rather than against the host root
    url = href if href.startswith('http') else urllib.parse.urljoin(base.rstrip('/') + '/forms/', href)
    try:
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()
    except Exception as e:
        return 'download failed: %s' % str(e)[:60]
    served = hashlib.sha256(data).hexdigest()
    declared = row.get('sha') or ''
    if not declared:
        return 'row declares no sha256'
    if not served.startswith(declared):
        return 'HASH MISMATCH: row declares %s, the download hashes %s (%d bytes)' % (declared, served[:12], len(data))
    return 'hash verified: %s, %d bytes' % (served[:12], len(data))


def main():
    result = {}
    bad = 0
    for host, base in HOSTS:
        try:
            r = rows(base)
        except Exception as e:
            print('  %-10s NOT-RUN: %s' % (host, e))
            bad += 1
            continue
        result[host] = r
        for name in FILES:
            row = r.get(name)
            if not row:
                print('  %-10s %-32s ABSENT from the page' % (host, name.rsplit('/', 1)[-1]))
                bad += 1
                continue
            note = verify(base, row) if row['state'] == 'OK' else ''
            print('  %-10s %-32s %-12s %-12s %-32s %s' % (host, name.rsplit('/', 1)[-1], row['state'],
                                                         row['verified'], row['download'], note))
            if row['state'] != 'OK' or not note.startswith('hash verified'):
                bad += 1
    if '--json' in sys.argv:
        print(json.dumps(result, indent=1))
    print('prometric rows: %s' % ('all OK on both hosts' if not bad else '%d row(s) not OK' % bad))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
