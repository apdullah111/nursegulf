#!/usr/bin/env python3
"""entryclaim.py - does each host serve the entry bundle its own build-id.json claims?

WHY THIS EXISTS. Every other instrument asks whether the two hosts agree with each other. None asks
whether a host agrees with ITSELF: /build-id.json publishes `entry_sha256` beside `entry_name`, and
nothing checked that the file the host serves at that name hashes to the value the host publishes.
A host can serve a stale bundle while claiming the new hash, and every comparison between hosts
would still read as a difference of generations rather than as a false claim.

On 18 December the served sign-in script differed between hosts for 28 minutes and cleared on its
own when one host rebuilt - a lag, not a lie. This instrument exists for the case that looks the
same and is not: a host whose served bytes do not match what its own build-id.json says they are.
That is silent, because the page loads and the bundle runs; only the hash knows.

WHAT IT COMPARES, per host, from that host's own responses:
  /build-id.json   source_sha, built_at, entry_name, entry_sha256
  /<entry_name>    the served bytes, hashed here

VERDICTS
  SELF-CLAIM-OK       served bytes hash to the entry_sha256 that host publishes
  SELF-CLAIM-FALSE    they do not. Exit 1, naming the host, both hashes and both sizes
  SOURCE-AGREE        the two hosts publish the same source_sha
  SOURCE-DIFFERS      they do not. Exit 1: one host is serving a different source while each may be
                      honestly serving its own build
  ENTRY-DIFFERS       the two hosts publish different entry_sha256 values. NOT a finding: the two
                      builds use different base paths (/nursegulf/ on github.io, / on pages.dev), so
                      their bundles are different bytes from the same source by construction. It is
                      printed with both sizes so a reader can see it is the base path and not a
                      content change

WHAT IT DOES NOT COVER: that the bundle is CORRECT or that the page runs it; whether the source_sha
it publishes is the source that was built (that is the deploy lane's provenance, and github.io
serves no deploy-source.json); and any file other than the entry bundle. servedparity.py owns the
runtime files a page fetches, hostparity.py owns the two hosts against each other.

Usage: python3 entryclaim.py [--json]      exit 0 all claims hold; 1 a false claim or a source
                                            mismatch; 3 NOT-RUN (a fetch failed)
       python3 entryclaim.py --self-test    the verdict table, asserted; exit 1 on FAIL
"""
import hashlib
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
UA = {'User-Agent': 'Mozilla/5.0 (compatible; NurseGulfEntryClaim/1.0; +https://nursegulf.com/)'}
TIMEOUT = 45


def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def age_min(iso):
    if not iso:
        return None
    try:
        t = datetime.fromisoformat(iso.replace('Z', '+00:00'))
    except Exception:
        return None
    return (datetime.now(timezone.utc) - t).total_seconds() / 60.0


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.status, r.read()


def read_host(name, base):
    """That host's own claim, and the bytes it actually serves at the name it claims."""
    out = dict(host=name, base=base, bid=None, served_sha=None, served_size=None, error=None)
    try:
        status, body = fetch(base + '/build-id.json')
        if status != 200:
            out['error'] = 'build-id.json answered %s' % status
            return out
        out['bid'] = json.loads(body.decode('utf-8'))
    except Exception as e:
        out['error'] = 'build-id.json: %s: %s' % (e.__class__.__name__, e)
        return out
    entry = (out['bid'].get('entry_name') or '').lstrip('/')
    if not entry:
        out['error'] = 'build-id.json names no entry_name'
        return out
    out['entry_path'] = '/' + entry
    try:
        status, body = fetch(base + '/' + entry)
        if status != 200:
            out['error'] = '%s answered %s' % (entry, status)
            return out
        out['served_sha'] = hashlib.sha256(body).hexdigest()
        out['served_size'] = len(body)
    except Exception as e:
        out['error'] = '%s: %s: %s' % (entry, e.__class__.__name__, e)
    return out


def verdict(pd, gh):
    """The whole truth table, pure, so --self-test can assert it without a network.

    Each argument is a dict with bid, served_sha and error. Returns (exit_code, lines).
    """
    lines = []
    code = 0
    for h in (pd, gh):
        if h.get('error'):
            lines.append('NOT-RUN %-9s %s' % (h['host'], h['error']))
            code = 3
    if code == 3:
        return code, lines
    for h in (pd, gh):
        claimed = (h['bid'].get('entry_sha256') or '')
        served = h.get('served_sha') or ''
        if not claimed:
            lines.append('NOT-RUN %-9s build-id.json publishes no entry_sha256 to check against' % h['host'])
            code = 3
            continue
        if served == claimed:
            lines.append('SELF-CLAIM-OK    %-9s %s serves %s, %s B, and it hashes to the entry_sha256 '
                         'that host publishes (%s)' % (h['host'], h.get('entry_path'), claimed[:16],
                                                       h.get('served_size'), h['bid'].get('built_at')))
        else:
            # FULL HASHES ON THIS LINE, SIXTEEN ON THE OK LINE, and the difference is who reads which.
            # The OK line is a heartbeat read at a glance; sixteen hex tells two bundles apart. This line
            # is the one somebody will verify by hand against build-id.json, and a truncated hash makes
            # that a copy-and-hope rather than a check.
            lines.append('SELF-CLAIM-FALSE %-9s %s publishes entry_sha256 %s but the bytes it serves '
                         'hash to %s (%s B). The host is serving a bundle it does not claim.'
                         % (h['host'], h.get('entry_path'), claimed, served, h.get('served_size')))
            code = 1
    src_pd = pd['bid'].get('source_sha') or ''
    src_gh = gh['bid'].get('source_sha') or ''
    if src_pd and src_pd == src_gh:
        lines.append('SOURCE-AGREE    both hosts publish source_sha %s' % src_pd[:12])
    else:
        lines.append('SOURCE-DIFFERS  pages.dev publishes %s, github.io publishes %s - one host is '
                     'serving a different source' % (src_pd or 'none', src_gh or 'none'))
        code = 1
    e_pd = (pd['bid'].get('entry_sha256') or '')
    e_gh = (gh['bid'].get('entry_sha256') or '')
    if e_pd and e_gh and e_pd != e_gh:
        lines.append('ENTRY-DIFFERS   the two bundles differ from the same source: pages.dev %s (%s B), '
                     'github.io %s (%s B). Expected - the builds use different base paths '
                     '(/nursegulf/ on github.io, / on pages.dev), so this is not a finding'
                     % (e_pd[:16], pd.get('served_size'), e_gh[:16], gh.get('served_size')))
    return code, lines


def self_test():
    def h(host, sha, served, err=None, src='a' * 40, entry='assets/index-x.js', size=10):
        return dict(host=host, entry_path=entry, served_sha=served, served_size=size, error=err,
                    bid=dict(source_sha=src, entry_sha256=sha, entry_name=entry.lstrip('/'),
                             built_at='2026-12-22T13:00:00Z'))
    cases = [
        ('both claims hold, sources agree', h('pages.dev', 'b' * 64, 'b' * 64), h('github.io', 'c' * 64, 'c' * 64), 0,
         ['SELF-CLAIM-OK', 'SELF-CLAIM-OK', 'SOURCE-AGREE', 'ENTRY-DIFFERS']),
        ('one host serves what it does not claim', h('pages.dev', 'b' * 64, 'b' * 64), h('github.io', 'c' * 64, 'd' * 64), 1,
         ['SELF-CLAIM-OK', 'SELF-CLAIM-FALSE']),
        ('the two hosts publish different sources', h('pages.dev', 'b' * 64, 'b' * 64, src='a' * 40),
         h('github.io', 'c' * 64, 'c' * 64, src='e' * 40), 1, ['SOURCE-DIFFERS']),
        ('a host could not be read', h('pages.dev', 'b' * 64, None, err='entry answered 404'),
         h('github.io', 'c' * 64, 'c' * 64), 3, ['NOT-RUN']),
        ('a host publishes no hash to check', h('pages.dev', '', 'b' * 64), h('github.io', 'c' * 64, 'c' * 64), 3,
         ['NOT-RUN']),
    ]
    bad = 0
    for name, pd, gh, want_code, want_lines in cases:
        code, lines = verdict(pd, gh)
        joined = '\n'.join(lines)
        ok = code == want_code and all(w in joined for w in want_lines)
        print('%s %-45s exit %d%s' % ('PASS' if ok else 'FAIL', name, code,
                                      '' if ok else ' (wanted exit %d and %s)' % (want_code, want_lines)))
        if not ok:
            bad += 1
            print('     got:\n       ' + joined.replace('\n', '\n       '))
    print('self-test: %s' % ('PASS' if not bad else 'FAIL %d of %d' % (bad, len(cases))))
    return 1 if bad else 0


def main():
    if '--self-test' in sys.argv:
        return self_test()
    as_json = '--json' in sys.argv
    read_at = now_iso()
    pd = read_host('pages.dev', HOSTS[0][1])
    gh = read_host('github.io', HOSTS[1][1])
    code, lines = verdict(pd, gh)
    if as_json:
        print(json.dumps(dict(read_at=read_at, pages_dev=pd, github_io=gh, exit=code), indent=1))
        return code
    print('entry claim: each host against its own build-id.json, read %s' % read_at)
    for h in (pd, gh):
        if not h.get('error'):
            a = age_min(h['bid'].get('built_at'))
            if a is not None:
                print('  %-9s built %s (%.1f min before the read)  entry %s'
                      % (h['host'], h['bid'].get('built_at'), a, h.get('entry_path')))
    for line in lines:
        print('  ' + line)
    print('  exit %d' % code)
    return code


if __name__ == '__main__':
    sys.exit(main())
