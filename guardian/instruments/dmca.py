#!/usr/bin/env python3
"""dmca.py - does GitHub's public takedown feed name this account?

WHY THIS EXISTS: GitHub cannot disable a single file. A notice means the repository owner is contacted
and given about one business day to delete or modify the content, and a notice alleging that the whole
contents infringe disables the whole repository. The gmail subscription is the primary alarm because
GitHub's message reaches him first; this scan is the backstop, because the public posting can be a day
behind the message.

WHAT IT PROVES: whether any notice in github/dmca for the current year names nursegulf or apdullah111.
Prints exactly one of NONE, FOUND or CHECK FAILED. FOUND prints the notice file, its GitHub URL, and
the lines that named the account.

DOES NOT COVER: private notices, notices for another account, or anything filed outside the public
repository. CHECK FAILED is a failure to check, never "nothing found".

USAGE: python3 dmca.py [--year YYYY] [--full] [--state PATH]
  --full re-scans every notice rather than only those new since the last run.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

p = argparse.ArgumentParser()
p.add_argument('--year', default='2026')
p.add_argument('--full', action='store_true')
p.add_argument('--state', default='/tmp/ng/uptime/dmca-state.json')
a = p.parse_args()

NAMES = re.compile(r'nursegulf|apdullah111', re.I)
API = 'https://api.github.com/repos/github/dmca/contents/%s' % a.year
UA = {'User-Agent': 'Mozilla/5.0 Chrome/157', 'Accept': 'application/vnd.github+json'}


def get(url, headers=None):
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


state = {'seen': [], 'last_run': None}
if os.path.exists(a.state):
    try:
        state = json.load(open(a.state))
    except Exception:
        pass

# the year directory holds month directories, not notices: list the months, then the notices in each
files = []
try:
    listing = json.loads(get(API))
    months = [f for f in listing if f.get('type') == 'dir']
    if not months:
        files = [(f['name'], f['download_url'], f['html_url']) for f in listing if f.get('name', '').endswith('.md')]
    for mth in months:
        mfiles = json.loads(get('https://api.github.com/repos/github/dmca/contents/%s' % mth['path']))
        for f in mfiles:
            if f.get('name', '').endswith('.md'):
                files.append((f['path'], f['download_url'], f['html_url']))
except Exception as e:
    print('CHECK FAILED: could not list github/dmca/%s (%s)' % (a.year, str(e)[:80]))
    sys.exit(2)

seen = set() if a.full else set(state.get('seen') or [])
todo = [f for f in files if f[0] not in seen]
print('github/dmca/%s: %d notices listed across %d months, %d to read' % (a.year, len(files), len({f[0].rsplit('/', 1)[0] for f in files}), len(todo)))

found = []
failed = []


def scan(item):
    name, dl, html = item
    raw = "https://raw.githubusercontent.com/github/dmca/master/" + urllib.parse.quote(name)
    try:
        body = get(raw)
    except Exception as e:
        return ('fail', name, html, str(e)[:60])
    hits = [ln.strip() for ln in body.splitlines() if NAMES.search(ln)]
    return ('hit', name, html, hits) if hits else ('miss', name, html, None)


with ThreadPoolExecutor(max_workers=10) as ex:
    for kind, name, html, info in ex.map(scan, todo):
        if kind == 'fail':
            failed.append((name, info))
        elif kind == 'hit':
            found.append((name, html, info))

state['seen'] = sorted(seen | {f[0] for f in files})
state['last_run'] = __import__('datetime').datetime.now().astimezone().isoformat(timespec='seconds')
os.makedirs(os.path.dirname(a.state), exist_ok=True)
json.dump(state, open(a.state, 'w'), indent=1)

if failed:
    print('CHECK FAILED: %d of %d notices could not be read, so this is not a clean result' % (len(failed), len(todo)))
    for name, err in failed[:5]:
        print('  ', name, err)
    sys.exit(2)
if found:
    print('FOUND: %d notice(s) naming the account' % len(found))
    for name, html, lines in found:
        print('  %s  %s' % (name, html))
        for ln in lines[:6]:
            print('     %s' % ln[:160])
    sys.exit(1)
print('NONE: %d notices read, none naming nursegulf or apdullah111' % len(todo))
print('DOES NOT COVER: private notices, other accounts, or filings outside the public repository.')
