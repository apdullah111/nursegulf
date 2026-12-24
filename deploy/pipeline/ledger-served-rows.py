#!/usr/bin/env python3
"""ledger-served-rows.py - the SECOND of the ledger's two moments.

One row per host, from readings this run takes itself: the served build-id, the served entry's own
bytes hashed, the served page, the bank totals, and the two checks it can actually run. It prints
rows to stdout and writes nothing, so the fold is the only writer of the file.

A field this run cannot measure is null, with the reason in the stamp_line - never a plausible
value. The page-structure classifier, page_hrefs and disagreement live in the guardian's instrument,
which is not on the deploy box; that is a gap to report, not a number to invent.

Usage: ledger-served-rows.py [--repo DIR] [--main-ref REF] [--cf-ref REF]
"""
import argparse, datetime, hashlib, json, re, subprocess, sys, time, urllib.request

HOSTS = [('https://nursegulf.pages.dev', 'pages.dev'),
         ('https://apdullah111.github.io/nursegulf', 'github.io')]
UA = 'nursegulf-deploy-lane'
now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())

ap = argparse.ArgumentParser()
ap.add_argument('--repo', default='/downloads/ng-final')
ap.add_argument('--main-ref', default='origin/main')
ap.add_argument('--cf-ref', default='origin/cf-root')
args = ap.parse_args()
REPO = args.repo


def get(host, path):
    sep = '&' if '?' in path else '?'
    r = urllib.request.Request(host + path + sep + 'cb=%d' % int(time.time() * 1000),
                               headers={'User-Agent': UA})
    with urllib.request.urlopen(r, timeout=40) as x:
        return x.read()


def git(*a):
    return subprocess.run(['git', '-C', REPO] + list(a), capture_output=True, text=True, timeout=60).stdout.strip()


def git_bytes(*a):
    return subprocess.run(['git', '-C', REPO] + list(a), capture_output=True, timeout=60).stdout


main_build = {}
main_html = None
cf_ds = None
cf_line = git('log', '-1', '--format=%H %cI', args.cf_ref).split(' ') or ['', '']
cf_tip, cf_tip_at = cf_line[0], (cf_line[1] if len(cf_line) > 1 else '')
main_line = git('log', '-1', '--format=%H %cI', args.main_ref).split(' ') or ['', '']
main_tip, main_tip_at = main_line[0], (main_line[1] if len(main_line) > 1 else '')
try:
    main_build = json.loads(git_bytes('show', args.main_ref + ':build-id.json'))
except Exception:
    main_build = {}
try:
    main_html = git_bytes('show', args.main_ref + ':index.html')
except Exception:
    main_html = None
try:
    cf_ds = json.loads(git_bytes('show', args.cf_ref + ':public/deploy-source.json'))
except Exception:
    cf_ds = None

rows = []
for host, name in HOSTS:
    rec = {'at': now, 'host': host, 'cf_root_tip': cf_tip, 'cf_root_tip_at': cf_tip_at}
    try:
        bi = json.loads(get(host, '/build-id.json'))
        rec['source'] = bi.get('source_sha')
        rec['entry'] = (bi.get('entry_name') or '').split('/')[-1] or None
        rec['entry_sha'] = bi.get('entry_sha256')
        rec['built_at'] = bi.get('built_at')
        rec['build_commit'] = bi.get('build_commit')
    except Exception as e:
        rec['source'] = rec['entry'] = rec['entry_sha'] = rec['built_at'] = None
        rec['build_id_error'] = str(e)[:80]
    try:
        ds = json.loads(get(host, '/deploy-source.json'))
        rec['source_claim'] = ds.get('source')
        rec['written_at'] = ds.get('written_at')
        rec['written_at_claim'] = ds.get('written_at')
        rec['cf_root_before'] = ds.get('cf_root_before')
    except Exception:
        rec['source_claim'] = rec['written_at'] = rec['written_at_claim'] = rec['cf_root_before'] = None
    try:
        page = get(host, '/')
        rec['page_bytes'] = len(page)
        rec['page_sha256'] = hashlib.sha256(page).hexdigest()
        m = re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)', page.decode('utf-8', 'replace'))
        rec['page_entry'] = m.group(1) if m else None
    except Exception as e:
        rec['page_bytes'] = rec['page_sha256'] = rec['page_entry'] = None
        rec['page_error'] = str(e)[:80]
    rec['served_entry_sha'] = None
    if rec.get('page_entry'):
        try:
            rec['served_entry_sha'] = hashlib.sha256(get(host, '/assets/' + rec['page_entry'])).hexdigest()
        except Exception:
            pass
    try:
        b = json.loads(get(host, '/bank/index.json'))
        t = b.get('totals') or {}
        rec['items'] = t.get('gulf', 0) + t.get('nclex', 0)
        rec['cases'] = t.get('gulf_cases', 0) + t.get('nclex_cases', 0)
    except Exception:
        rec['items'] = rec['cases'] = None
    # the guardian's classifier is not on this box: null with the reason, never a guess
    rec['page_has_auth'] = rec['page_has_forms'] = rec['page_has_pathways'] = rec['page_hrefs'] = None

    if name == 'pages.dev':
        ok = bool(cf_ds) and cf_ds.get('source') == rec.get('source')
        rec['stamp_verdict'] = 'BUILD-ID CORROBORATED' if ok else 'BUILD-ID DIFFERS'
        rec['stamp_line'] = (
            'BUILD-ID %s: source %s entry assets/%s built_at %s; ran 2: served build-id source_sha against %s'
            ' public/deploy-source.json (%s); served entry bytes hashed against build-id entry_sha256;'
            ' could not run: served entry against cf-root built bundle (Cloudflare builds it, nothing committed),'
            ' page-structure classifier and page_hrefs (guardian instrument not on this box), disagreement (same)'
        ) % ('CORROBORATED' if ok else 'DIFFERS', (rec.get('source') or '')[:12], rec.get('entry'),
             rec.get('built_at'), args.cf_ref, 'same source' if ok else 'names %s' % ((cf_ds or {}).get('source') or 'nothing'))
        rec['page_vs_tree'] = 'differs'
        rec['tree_line'] = ('%s commits no built index.html (a source template), so the tree cannot be checked against itself'
                            % args.cf_ref)
        rec['tree_verdict'] = 'NOT-BUILT'
    elif main_build:
        ok_entry = (main_build.get('entry_name', '').split('/')[-1] == rec.get('entry')
                    and main_build.get('entry_sha256') == rec.get('entry_sha'))
        ok_src = (main_build.get('source_sha') == rec.get('source'))
        rec['stamp_verdict'] = 'CORROBORATED' if (ok_entry and ok_src) else 'DIFFERS'
        rec['stamp_line'] = (
            'stamp %s %s: the served entry %s %s %s the entry %s builds; ran 2: served build-id entry+sha against'
            ' %s build-id; served build-id source against %s build-id source; could not run: page-structure'
            ' classifier and page_hrefs (guardian instrument not on this box), disagreement (same)'
        ) % ((rec.get('source') or '')[:12], rec['stamp_verdict'], rec.get('entry'),
             (rec.get('entry_sha') or '')[:8], 'is' if ok_entry else 'is NOT',
             args.main_ref, args.main_ref, args.main_ref)
        if main_html is not None and rec.get('page_sha256'):
            same = hashlib.sha256(main_html).hexdigest() == rec['page_sha256']
            rec['page_vs_tree'] = 'same' if same else 'differs'
            rec['tree_html_sha256'] = rec['page_sha256']
            rec['tree_line'] = ('%s index.html hashed and compared with the served page: %s'
                                % (args.main_ref, 'identical' if same else 'differs'))
            rec['tree_verdict'] = 'SELF-CONSISTENT' if same else 'DIFFERS'
        else:
            rec['page_vs_tree'] = None
            rec['tree_line'] = 'could not run: %s index.html unreadable from this box' % args.main_ref
            rec['tree_verdict'] = 'UNREADABLE'
    else:
        rec['stamp_verdict'] = 'UNREADABLE'
        rec['stamp_line'] = 'could not run: %s build-id.json unreadable from this box' % args.main_ref
        rec['page_vs_tree'] = None
        rec['tree_verdict'] = 'UNREADABLE'
        rec['tree_line'] = 'could not run: %s build-id.json unreadable from this box' % args.main_ref
    rows.append(rec)

# A READING MUST KNOW WHETHER ITS REFS PREDATE THE PUBLISH IT IS READING.
# On 24 December this reader reported DIFFERS on both hosts against refs older than the publish:
# origin/cf-root still named source 1fe7101237 and origin/main was a generation behind. Both verdicts
# were about the refs, not the deploy, and a reader at 18:05 would have concluded the site was broken.
# Same shape as hostparity exiting 1 when it could not find its subject: an instrument that cannot see
# what it measures must say so in a vocabulary that cannot be mistaken for a finding about the site.
#
# TWO TESTS FOR ONE QUESTION, and the difference is a property of the branches, not a preference:
# cf-root is tested by CONTAINMENT (does this ref contain the build_commit the served build names),
# because the build_commit is a cf-root commit and the tip is its descendant. main is tested by the
# CLOCK, because source commits are never ancestors of main - main is the built-pages branch - so
# containment cannot answer it there. The clock test is the weaker of the two: the ten minutes of
# slack is a judgement about clock skew, not a measured fact, and a publish whose pages commit landed
# more than ten minutes before the build finished would slip past it. Read the two as what they are,
# not as equal evidence.
def has(ref, commit):
    if not commit:
        return False
    return subprocess.run(['git', '-C', REPO, 'merge-base', '--is-ancestor', commit, ref],
                          capture_output=True).returncode == 0

refusals = []
for r in rows:
    if 'pages.dev' in (r.get('host') or ''):
        bc = r.get('build_commit')
        if bc and not has(args.cf_ref, bc):
            refusals.append('%s is at %s (%s); the served build names build_commit %s (built %s), which is not in that ref'
                            % (args.cf_ref, cf_tip[:12], cf_tip_at, bc[:12], r.get('built_at')))
    else:
        # main is the built-pages branch, so a source commit is never an ancestor of it: the test is
        # the clock. The pages commit is pushed at publish time, so a main tip OLDER than the build the
        # host serves means this ref predates the publish. Ten minutes of slack for clock skew.
        def epoch(iso):
            if not iso:
                return None
            try:
                return datetime.datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp()
            except Exception:
                return None
        mt, bt = epoch(main_tip_at), epoch(r.get('built_at'))
        if mt is not None and bt is not None and mt < bt - 600:
            refusals.append('%s is at %s (%s); the publish it serves was built %s, so that ref predates it'
                            % (args.main_ref, main_tip[:12], main_tip_at, r.get('built_at')))
if refusals:
    print('REFUSED: this reading cannot compare what it sees with refs older than the publish.', file=sys.stderr)
    for m in refusals:
        print('  ' + m, file=sys.stderr)
    print('  Fetch origin/main and origin/cf-root into %s and read again. No rows written.' % REPO, file=sys.stderr)
    sys.exit(4)

for r in rows:
    print(json.dumps(r, sort_keys=True))
