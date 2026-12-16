#!/usr/bin/env python3
"""deployledger.py - what was live, written when it was live, ON EVERY HOST.

Appends one line per (host, deploy) to guardian/deploy-ledger.jsonl. Idempotent: a deploy already in
the ledger is not written twice. Four numbers, four questions, none of them inferable from another:

  deploy-source.json source     the source identity at build time. The right thing to quote for
                                "what did this deploy build from", and NOT a durable pointer: the
                                commit may stop existing on the branch after the next rebase.
  origin/cf-root tip            where the branch is NOW, read from a fresh fetch every run. A tip
                                cached in a clone is a stale tip wearing a number's clothes.
  cv/sets.json built_at         a CONTENT clock - when that file was generated - not a deploy time.
                                On 14 Dec it was 24 minutes after the deploy was written.
  entry chunk (assets/index-*)  the thing that does NOT move on a rebuild. It moves only when the JS
                                changes, which is why it is not a deployment identity either.

BOTH HOSTS, added 16 Dec 2026. Until then this read nursegulf.pages.dev only, and on 16 Dec at
12:14:39Z github.io took a publish (source d7c2184c8aaa, entry index-CRkxkxH0.js, a new SnleExam
chunk carrying the break-copy fix) that the ledger never recorded, because pages.dev was still on
dd2a14a18667. A ledger of what was served that reads one host is half a ledger: the host that moved
was the one not being read. Each line now carries its host, and the dedupe key includes it.

THE SOURCE SHA IS A CITATION, NOT A PARENT. The publish does not merge the source branch's history:
it builds that tree and commits it as new commits on main, then carries the same tree to cf-root
through a rebase. So a source sha in a deploy can never be an ancestor of main or cf-root, and
looking for it there is looking on the wrong branch - on 14 Dec it was on origin/source, where its
subject read "bank: batch 129 brings the bank to 3,301", matching the item count the site served.
The ledger records the subject when the commit is resolvable, so the citation carries its own gloss.

Why the ledger exists: on 14 Dec the deployed source sha (76cbb5ac) was not reachable from either
branch a few hours later, so "what was serving on 14 December" could not be answered from the repo.
A record of what was served has to be captured when it is served, because the thing it points at is
not guaranteed to persist. That is the same lesson as the asset retention window, one layer down.

Usage: python3 deployledger.py [--file PATH] [--dry]
"""
import json, os, re, subprocess, sys, time, urllib.request

HOSTS = ('https://nursegulf.pages.dev', 'https://apdullah111.github.io/nursegulf')
REPO = next((c for c in ('/tmp/ngrepo', '/tmp/guardian') if os.path.isdir(os.path.join(c, '.git'))), '/tmp/ngrepo')
LEDGER = os.path.join(REPO, 'guardian', 'deploy-ledger.jsonl')
UA = 'nursegulf-guardian'
now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def get(base, path):
    r = urllib.request.Request(base + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000),
                              headers={'User-Agent': UA})
    with urllib.request.urlopen(r, timeout=40) as x:
        return x.read().decode('utf-8', 'replace')


def probe(base, tip):
    """One host's deploy record, or a record with the failure named rather than a guessed value."""
    rec = {'at': now, 'host': base}
    rec['cf_root_tip'], rec['cf_root_tip_at'] = tip
    try:
        ds = json.loads(get(base, '/deploy-source.json'))
        rec['source'] = ds.get('source')
        rec['written_at'] = ds.get('written_at')
        rec['cf_root_before'] = ds.get('cf_root_before')
    except Exception as e:
        rec['source'] = None
        rec['deploy_source_error'] = str(e)[:80]
    # the citation, with its own subject when the source branch has been fetched
    if rec.get('source'):
        try:
            sub = subprocess.run(['git', '-C', REPO, 'log', '-1', '--format=%s', rec['source']],
                                 capture_output=True, text=True, timeout=20).stdout.strip()
            rec['source_subject'] = sub or None
        except Exception:
            rec['source_subject'] = None
    try:
        rec['built_at'] = json.loads(get(base, '/cv/sets.json')).get('built_at')
    except Exception:
        rec['built_at'] = None
    try:
        m = re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)', get(base, '/'))
        rec['entry'] = m.group(1) if m else None
    except Exception:
        rec['entry'] = None
    try:
        b = json.loads(get(base, '/bank/index.json'))
        rec['items'] = (b.get('totals') or {}).get('gulf', 0) + (b.get('totals') or {}).get('nclex', 0)
        rec['cases'] = (b.get('totals') or {}).get('gulf_cases', 0) + (b.get('totals') or {}).get('nclex_cases', 0)
    except Exception:
        rec['items'] = rec['cases'] = None
    return rec


# where the branch is now, from a fresh fetch - never from a cached ref. Repo state, so once per run.
tip = (None, None)
try:
    subprocess.run(['git', '-C', REPO, 'fetch', '-q', '--depth=1', 'origin',
                    '+refs/heads/cf-root:refs/remotes/origin/cf-root'], capture_output=True, timeout=90)
    o = subprocess.run(['git', '-C', REPO, 'log', '-1', '--format=%H %cI', 'origin/cf-root'],
                       capture_output=True, text=True, timeout=30).stdout.strip()
    tip = tuple(o.split(' ', 1))
except Exception:
    pass

existing = []
if os.path.exists(LEDGER):
    for line in open(LEDGER):
        line = line.strip()
        if not line:
            continue
        try:
            existing.append(json.loads(line))
        except Exception:
            pass

for base in HOSTS:
    rec = probe(base, tip)
    key = (rec.get('host'), rec.get('source'), rec.get('written_at'), rec.get('entry'))
    dupe = any((e.get('host'), e.get('source'), e.get('written_at'), e.get('entry')) == key for e in existing)
    print('deployledger: %-45s source %s written %s | entry %s | items %s | cases %s'
          % (base, str(rec.get('source'))[:12], rec.get('written_at'), rec.get('entry'),
             rec.get('items'), rec.get('cases')))
    if dupe:
        print('  already in the ledger (%d line(s)); nothing written' % len(existing))
        continue
    if '--dry' in sys.argv:
        print('  dry run: would append %s' % json.dumps(rec, sort_keys=True))
        continue
    os.makedirs(os.path.dirname(LEDGER), exist_ok=True)
    with open(LEDGER, 'a') as f:
        f.write(json.dumps(rec, sort_keys=True) + '\n')
    existing.append(rec)
    print('  appended to %s (%d line(s) now)' % (LEDGER, len(existing)))
print('deployledger: cf-root tip %s at %s' % (str(tip[0])[:8], tip[1]))
