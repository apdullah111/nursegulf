#!/usr/bin/env python3
"""deployledger.py - what was live, written when it was live, ON EVERY HOST.

Appends one line per (host, deploy) to guardian/deploy-ledger.jsonl. Idempotent: a deploy already in
the ledger is not written twice. Four numbers, four questions, none of them inferable from another:

  deploy-source.json source     the source identity at build time, and only when the host's served
                                entry corroborates it. A stamp is a claim the publisher writes; the
                                entry chunk is an observation. On 17 Dec 2026 github.io served a stamp
                                declaring b4ff3e053 beside an entry the branch builds, and the stamp
                                rode with the assets half of a publish while the pages half waited on
                                a rate limit - a row that quotes a stamp nothing checked is a row that
                                can put a false provenance into history. So every row now carries the
                                verdict: CORROBORATED, BUILD-ID CORROBORATED (the branch carries no
                                built entry, so the host's own bytes are checked against the host's
                                own build record and that record's source against the branch stamp),
                                UNCORROBORATED (nothing could be compared at all), or DISAGREES, in
                                which case the source and written_at are withheld and the served
                                entry is quoted instead. See servedstamp.py.
  NOT a durable pointer either: the commit may stop existing on the branch after the next rebase.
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
import datetime
import json, os, re, subprocess, sys, time, urllib.request
import servedstamp

# The bar for promoting a provisional row to a finding. Two readings closer together than this are one
# reading, because a normal publish spends two or three minutes between its assets commit and its index
# commit (main, 18 Dec 15:40 Cairo: "two readings 80 seconds apart are one reading").
MIN_PROMOTE_MINUTES = 10


def _parse(ts):
    if not ts:
        return None
    try:
        return datetime.datetime.fromisoformat(str(ts).replace('Z', '+00:00'))
    except Exception:
        return None


def _minutes_between(a, b):
    da, db = _parse(a), _parse(b)
    if not da or not db:
        return None
    return (db - da).total_seconds() / 60.0


def _plus_minutes(ts, minutes):
    d = _parse(ts)
    if not d:
        return None
    return (d + datetime.timedelta(minutes=minutes)).strftime('%Y-%m-%dT%H:%M:%SZ')


HOSTS = ('https://nursegulf.pages.dev', 'https://apdullah111.github.io/nursegulf')
REPO = next((c for c in ('/tmp/ngrepo', '/tmp/guardian') if os.path.isdir(os.path.join(c, '.git'))), '/tmp/ngrepo')
LEDGER = os.path.join(REPO, 'guardian', 'deploy-ledger.jsonl')

# WHICH BRANCH THE RECORD LIVES ON, AND WHY IT MOVED (main, 24 Dec 2026). The ledger lived on
# origin/guardian, which is where this reader looked for it - wrong twice over. It is a record of
# deploys, the deploy lane is its writer, and a record that only a watcher's box holds dies when that
# box is rebuilt. Main moved the file to origin/source and made the deploy lane append to it on every
# publish. So this compares what it can see against SOURCE's copy, and a difference is now a finding
# about the publisher - a deploy that went unrecorded, or a row nobody published - rather than a filing
# annoyance. Read it that way.
LEDGER_REF = os.environ.get('DEPLOYLEDGER_REF', 'origin/source')
UA = 'nursegulf-guardian'
now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def get(base, path):
    r = urllib.request.Request(base + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000),
                              headers={'User-Agent': UA})
    with urllib.request.urlopen(r, timeout=40) as x:
        return x.read().decode('utf-8', 'replace')


def probe(base, tip, srv, state, line):
    """One host's deploy record, or a record with the failure named rather than a guessed value.

    The stamp is recorded as a claim, and quoted as provenance only when the served entry
    corroborates it. A DISAGREES row keeps the claim in source_claim and leaves source empty, so the
    ledger can never be read later as "this is what was served"."""
    rec = {'at': now, 'host': base}
    rec['cf_root_tip'], rec['cf_root_tip_at'] = tip
    ds = srv.get('stamp') or {}
    rec['stamp_verdict'] = state
    rec['stamp_line'] = line
    rec['source_claim'] = ds.get('source')
    rec['written_at_claim'] = ds.get('written_at')
    rec['cf_root_before'] = ds.get('cf_root_before')
    rec['source'] = ds.get('source') if state != 'DISAGREES' else None
    rec['written_at'] = ds.get('written_at') if state != 'DISAGREES' else None
    if srv.get('error'):
        rec['deploy_source_error'] = srv['error']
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
    rec['entry'] = srv.get('entry')
    rec['entry_sha'] = srv.get('entry_sha')
    try:
        b = json.loads(get(base, '/bank/index.json'))
        rec['items'] = (b.get('totals') or {}).get('gulf', 0) + (b.get('totals') or {}).get('nclex', 0)
        rec['cases'] = (b.get('totals') or {}).get('gulf_cases', 0) + (b.get('totals') or {}).get('nclex_cases', 0)
    except Exception:
        rec['items'] = rec['cases'] = None
    return rec


# where the branches are now, from a fresh fetch - never from a cached ref. Repo state, once per run.
BRANCH = {'https://nursegulf.pages.dev': 'origin/cf-root',
          'https://apdullah111.github.io/nursegulf': 'origin/main'}
tips = {}
try:
    subprocess.run(['git', '-C', REPO, 'fetch', '-q', '--depth=1', 'origin',
                    '+refs/heads/cf-root:refs/remotes/origin/cf-root',
                    '+refs/heads/main:refs/remotes/origin/main'], capture_output=True, timeout=90)
    for b in set(BRANCH.values()):
        o = subprocess.run(['git', '-C', REPO, 'log', '-1', '--format=%H %cI', b],
                           capture_output=True, text=True, timeout=30).stdout.strip()
        tips[b] = tuple(o.split(' ', 1)) if o else (None, None)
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
    ref = BRANCH[base]
    srv = servedstamp.served(base)
    com = servedstamp.committed(REPO, ref)
    t = servedstamp.tree(REPO, ref)
    state, line = servedstamp.verdict(srv, com, t=t)
    tstate, tline = servedstamp.tree_verdict(t)
    rec = probe(base, tips.get(ref, (None, None)), srv, state, line)
    rec['tree_verdict'], rec['tree_line'] = tstate, tline
    # THE WITNESS IS THE SERVED HTML, NOT THE STAMP (main, 18 Dec 15:50 Cairo). On github.io the stamp
    # is written BEFORE the page follows it, so a build-id.json naming a commit is not evidence that the
    # commit's HTML is being served. So every row now carries the page's own bytes: the sha256 of the
    # served index.html, the same hash for the branch's committed index.html when there is one, and a
    # verdict that says whether the two are the same page. The stamp is then only used to say which tree
    # we were looking for.
    page = {'page_sha256': srv.get('html_sha'), 'page_entry': srv.get('entry')}
    try:
        served_html = servedstamp.fetch(base + '/')
        page['page_bytes'] = len(served_html)
        page['page_hrefs'] = served_html.count(b'href="/')
        page['page_has_pathways'] = b'Pathways' in served_html
        page['page_has_forms'] = b'>Forms<' in served_html or b'Forms<' in served_html
        page['page_has_auth'] = b'Analytics' in served_html
    except Exception as e:
        page['page_error'] = str(e)[:60]
    tree_html = servedstamp.blob(REPO, ref, 'index.html') or servedstamp.blob(REPO, ref, 'public/index.html')
    page['tree_html_sha256'] = servedstamp.sha(tree_html) if tree_html else None
    if page.get('page_sha256') and page.get('tree_html_sha256'):
        page['page_vs_tree'] = 'same' if page['page_sha256'] == page['tree_html_sha256'] else 'differs'
    else:
        page['page_vs_tree'] = 'uncomparable'
    rec.update(page)
    # name the state rather than leaving the next reader to derive it
    if page['page_vs_tree'] == 'differs':
        stamp_names_tree = bool(rec.get('source')) and rec.get('stamp_verdict') in ('CORROBORATED', 'BUILD-ID CORROBORATED')
        rec['disagreement'] = 'stamp-leads-page' if stamp_names_tree else 'host-lags-tree'
    elif rec.get('stamp_withheld'):
        rec['disagreement'] = 'stamp-withheld-page-matches-tree'
    print('  page : sha %s %s B | tree %s | %s%s' % (
        str(page.get('page_sha256'))[:12], page.get('page_bytes'), str(page.get('tree_html_sha256'))[:12],
        page.get('page_vs_tree'), (' -> ' + rec['disagreement']) if rec.get('disagreement') else ''))
    # RUN THIS BEFORE THE LANE'S FOLD, OR IT WILL DEDUPE AND WRITE NOTHING (24 December 2026).
    # The key below is the same four values the deploy lane's reader puts in its served rows: written_at is
    # deploy-source.json's stamp and entry is the chunk the page names, so a deploy the lane has already
    # folded looks identical to one this instrument is about to write. That is not a fault in the dedupe -
    # refusing to write a second copy of a row that is already there is the same instinct as the honest
    # nulls - but it means the ORDER decides who writes. On 24 December the lane folded first twice and
    # this instrument wrote nothing on either publish, while agreeing with both rows. Order for a publish:
    # publish -> read the served rows -> run this -> commit and push its row -> then the lane's fold.
    key = (rec.get('host'), rec.get('source'), rec.get('written_at'), rec.get('entry'))
    dupe = any((e.get('host'), e.get('source'), e.get('written_at'), e.get('entry')) == key for e in existing)
    print('deployledger: %-45s source %s written %s | entry %s %s | items %s | cases %s'
          % (base, (str(rec.get('source'))[:12] if rec.get('source') else 'WITHHELD'),
             (rec.get('written_at') or 'WITHHELD'), rec.get('entry'), str(rec.get('entry_sha'))[:8],
             rec.get('items'), rec.get('cases')))
    print('  stamp: %s' % rec['stamp_line'])
    print('  tree : %s' % rec['tree_line'])
    # A WITHHELD STAMP IS A VALUE, NOT A NULL (main, 18 Dec 11:31 Cairo). The ledger's key is
    # host + source + written_at + entry, so a row whose source and written_at are both null can never
    # be matched, deduplicated or corroborated - and refusing to write it would leave the case with no
    # durable record at all, a line in one cycle's output that the next cycle overwrites. So the
    # absence is named instead: source becomes the string "withheld" and written_at becomes the
    # observation minute, which makes the key unique and the row dedupable. The claims the host made
    # are already kept in source_claim and written_at_claim, so nothing is lost; stamp_withheld marks
    # the row for counting. Six rows written between 17 Dec 11:25 and 18 Dec 09:30 were relabelled this
    # way on 18 Dec, so "N of M rows carry a withheld stamp" is now a number that can be watched.
    if not (rec.get('source') and rec.get('written_at')):
        rec['source'] = 'withheld'
        rec['written_at'] = rec.get('at')
        rec['stamp_withheld'] = True
        print('  WITHHELD STAMP: the host served %s without a readable stamp (claimed source %r, claimed written %r); '
              'recording the row as withheld at %s so it can be matched and counted.'
              % (rec.get('entry'), rec.get('source_claim'), rec.get('written_at_claim'), rec.get('at')))
    # A SINGLE READING IS NOT A FACT (main, 18 Dec 15:38 Cairo). A tree caught between two commits is not
    # a tree that lies, it is a tree in the middle of being written - so a withheld stamp on its own is
    # recorded as PROVISIONAL and only becomes a finding when the NEXT cycle sees the same disagreement.
    # Two consecutive readings is the bar, exactly as it is for an HTTP 410 on a job.
    #   first withheld reading      -> provisional row, printed PROVISIONAL
    #   next cycle withheld again   -> both rows marked stuck, printed STUCK PUBLISH
    #   next cycle corroborates     -> the provisional row annotated resolved: transient
    # The row to compare against is the last UNRESOLVED withheld row for this host, not simply the last
    # row: once a host corroborates, its newest row is consistent and comparing against that would leave
    # every older provisional row provisional for ever. Corrected 18 Dec after rows 51-52 stayed open
    # through a cycle in which github.io matched its tree exactly.
    prev = None
    for e in reversed(existing):
        if e.get('host') == rec.get('host') and e.get('stamp_withheld') and not e.get('resolved'):
            prev = e
            break
    changed = False
    if rec.get('stamp_withheld'):
        rec['provisional'] = True
        rec['due_at'] = _plus_minutes(rec.get('at'), MIN_PROMOTE_MINUTES)
        # THE SAME DISAGREEMENT, NOT THE SAME HOST. Two withheld readings about DIFFERENT entries are two
        # mid-publish states, not one that has persisted: on 18 Dec 16:38 Cairo an unresolved row from
        # 13:37 (entry index-Cz6E0R-R.js) was paired with a fresh reading on index-PHNFf5Id.js and called
        # a STUCK PUBLISH, when the host had simply published again and lagged the tree again. Promotion
        # now requires the entry to match; an older unresolved row on a different entry is marked
        # superseded instead, because a later entry means that publish did complete.
        if prev is not None and prev.get('entry') != rec.get('entry'):
            prev['resolved'] = 'superseded'
            prev['resolved_at'] = rec.get('at')
            changed = True
            print('  SUPERSEDED: the unresolved withheld row from %s was about entry %s, and this host now serves '
                  '%s - a later entry means that publish completed, so the older row is marked superseded rather '
                  'than paired with this one.' % (prev.get('at'), prev.get('entry'), rec.get('entry')))
            prev = None
        if prev is not None:
            gap = _minutes_between(prev.get('at'), rec.get('at'))
            if gap is not None and gap < MIN_PROMOTE_MINUTES:
                # TWO READINGS 80 SECONDS APART ARE ONE READING (main, 18 Dec 15:40 Cairo). A normal
                # publish spends two or three minutes between its assets commit and its index commit,
                # so a second reading inside MIN_PROMOTE_MINUTES cannot tell a mid-publish from a stuck
                # one. A publish that takes three minutes cannot survive a ten-minute bar, and a real
                # stuck publish will not resolve itself in ten minutes either.
                print('  SECOND READING TOO SOON: %.0f minutes after the previous withheld row (%s), so the two are one '
                      'reading. The second reading is due at %s; this row is provisional until then.'
                      % (gap, prev.get('at'), rec.get('due_at')))
            else:
                rec['stuck'] = True
                prev['stuck'] = True
                changed = True
                print('  STUCK PUBLISH: the previous withheld reading for this host was %s minutes earlier (%s, entry %s), '
                      'past the %d-minute bar. That is a publish that has not completed rather than one in flight.'
                      % (('%.0f' % gap) if gap is not None else 'unknown', prev.get('at'), prev.get('entry'),
                         MIN_PROMOTE_MINUTES))
        else:
            print('  PROVISIONAL: one reading of a withheld stamp is not a finding, and the page witness says %s. '
                  'A second reading is due at %s; the same disagreement then makes it a STUCK PUBLISH, a consistent '
                  'page makes this row transient.'
                  % (rec.get('disagreement') or 'nothing yet', rec.get('due_at')))
    elif prev is not None:
        prev['resolved'] = 'transient'
        prev['resolved_at'] = rec.get('at')
        changed = True
        print('  TRANSIENT: the previous cycle recorded a withheld stamp for this host at %s; this cycle corroborates '
              'the tree, so that row was a publish mid-flight and is annotated resolved: transient.' % prev.get('at'))
    if changed:
        with open(LEDGER, 'w') as f:
            for e in existing:
                f.write(json.dumps(e, sort_keys=True) + '\n')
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
for b in sorted(tips):
    print('deployledger: %s tip %s at %s' % (b, str(tips[b][0])[:8], tips[b][1]))

# A LEDGER NOBODY DIFFS STOPS BEING THE RECORD. The bootstrap guard keeps live rows that a reset would
# eat, which is what it was built for - but keeping them is not the same as making the divergence
# visible. On 18 December rows 32-33 sat in the live file and not on the branch until someone happened
# to look, and only because the guard made them look. So the count is part of the normal output rather
# than something a reader has to think to ask for: live N rows, branch M, and one line when they differ.
live_rows = len(existing)
branch_rows = None
try:
    # The ref path must be RELATIVE to the repo: LEDGER is absolute, so joining it onto the ref asked
    # git for 'origin/guardian:/tmp/...' and got a non-zero exit - which this line would have reported as
    # UNREADABLE on every run, a warning that always fires being the same as no warning at all.
    out = subprocess.run(['git', '-C', REPO, 'show', LEDGER_REF + ':' + os.path.relpath(LEDGER, REPO)],
                         capture_output=True, text=True, timeout=30)
    if out.returncode == 0:
        branch_rows = len([l for l in out.stdout.splitlines() if l.strip()])
except Exception:
    branch_rows = None
if branch_rows is None:
    print('deployledger: ledger rows live %d, branch UNREADABLE - a divergence cannot be ruled out' % live_rows)
elif branch_rows != live_rows:
    if live_rows > branch_rows:
        print('deployledger: LEDGER DIVERGES - live %d rows, branch %d; %d row(s) exist only here and a reset '
              'would lose them unless they are patched out' % (live_rows, branch_rows, live_rows - branch_rows))
    else:
        print('deployledger: LEDGER DIVERGES - live %d rows, branch %d; the branch has %d row(s) this file '
              'does not, so this copy is behind' % (live_rows, branch_rows, branch_rows - live_rows))
else:
    print('deployledger: ledger rows live %d, branch %d - no divergence' % (live_rows, branch_rows))
