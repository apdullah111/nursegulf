#!/usr/bin/env python3
"""asset_audit3.py - photographs on the site, sorted into the three states that matter.

WHY THIS EXISTS: the ledger and the bank are different objects. The ledger (public/credits/assets.json
on the source branch) says, per hospital and kind, where an image came from and what licence it is
under. The bank (interview/bank.json, served) says which photographs a card actually renders. A
photograph is only safe when both agree, and the gap between them has three shapes that must never be
added together.

THE THREE STATES
  1. referenced and sourced     the card renders it, and the ledger names where it came from
  2. referenced and UNSOURCED   the card renders it, and the ledger has no source for it
  3. unreferenced and served    a file with a public URL that no card renders. Not a gallery asset:
                                invisible to the person who would complain, visible to the person who
                                would serve a notice

WHAT IT PROVES: the count in each state, and the names in states 2 and 3.
DOES NOT COVER: whether a licence actually permits the use, whether the source URL still resolves, or
any image the deploy tree does not hold (it reads the tree, not the CDN). A file counted here as
unreferenced may be referenced by a page that builds its list at runtime from something other than
bank.json.

USAGE: python3 asset_audit3.py [--base URL] [--repo PATH] [--branch main] [--ledger-branch source]
"""
import argparse
import json
import re
import subprocess
import sys
import urllib.request

p = argparse.ArgumentParser()
p.add_argument('--base', default='https://nursegulf.pages.dev')
p.add_argument('--repo', default='/tmp/ngrepo')
p.add_argument('--branch', default='origin/main')
p.add_argument('--ledger-branch', default='origin/source')
p.add_argument('--ledger-path', default='public/credits/assets.json')
a = p.parse_args()

UA = {'User-Agent': 'Mozilla/5.0 Chrome/157'}


def fetch_json(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode('utf-8', 'replace'))


def git(*args):
    return subprocess.run(['git', '-C', a.repo] + list(args), capture_output=True, text=True, check=True).stdout


bank = fetch_json('%s/interview/bank.json?cb=1' % a.base.rstrip('/'))
cols = bank.get('collections') or []

# every photograph the served cards render, and the collection that renders it
referenced = {}          # base name -> collection id
for c in cols:
    cid = c.get('id')
    srcs = []
    if isinstance(c.get('photo'), str):
        srcs.append(c['photo'])
    for ph in (c.get('photos') or []):
        if isinstance(ph, dict) and ph.get('src'):
            srcs.append(ph['src'])
    for s in srcs:
        m = re.search(r'([^/]+?)(?:-(?:320|480|640|720|960|1080|1280|1600|1920|t\d{3}|w\d+))?\.webp$', s)
        if m:
            referenced.setdefault(m.group(1), set()).add(cid)

# every photograph file the deploy tree holds
files = [ln for ln in git('ls-tree', '-r', '--name-only', a.branch).splitlines() if re.search(r'interview/photos/.*\.webp$', ln)]
bases = set()
for f in files:
    m = re.search(r'([^/]+?)(?:-(?:320|480|640|720|960|1080|1280|1600|1920|t\d{3}|w\d+))?\.webp$', f)
    if m:
        bases.add(m.group(1))

# the ledger, keyed by collection
ledger = json.loads(git('show', '%s:%s' % (a.ledger_branch, a.ledger_path)))
sourced = set()
for row in ledger:
    if row.get('kind') == 'photo' and row.get('source_url') and row.get('collection'):
        sourced.add(row['collection'])

ref_sourced, ref_unsourced = [], []
for base, cids in sorted(referenced.items()):
    if cids & sourced:
        ref_sourced.append(base)
    else:
        ref_unsourced.append(base)

unref = sorted(b for b in bases if b not in referenced)
unref_with_source = [b for b in unref if any(b in (cid or '') or (cid or '') in b for cid in sourced)]

print('photograph audit  %s  branch %s  ledger %s  read on the live bank.json' % (a.base, a.branch, a.ledger_path))
print('  files in the tree          %d  (%d distinct bases)' % (len(files), len(bases)))
print('  referenced by a card       %d bases' % len(referenced))
print('  1 referenced and sourced   %d' % len(ref_sourced))
print('  2 referenced and UNSOURCED %d' % len(ref_unsourced))
print('  3 unreferenced and served  %d  (%d look like a known collection, %d match nothing)' % (len(unref), len(unref_with_source), len(unref) - len(unref_with_source)))
if ref_unsourced:
    print('  state 2 names: %s' % ' '.join(ref_unsourced[:20]))
if unref:
    print('  state 3 names: %s' % ' '.join(unref[:20]))
print('DOES NOT COVER: whether a licence permits the use, whether a source URL resolves, or anything outside the deploy tree. The three numbers are separate populations and are never summed.')
