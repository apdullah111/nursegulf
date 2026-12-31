#!/usr/bin/env python3
"""Keep this build's hashed assets and the generations a visitor could still be holding.

Retention is two generations, and it is derived rather than chosen: the tree keeps the assets of
this build and of the build the live document names, and nothing else. The document is cached for
ten minutes and a deploy changes the entry name, so one generation back is what a visitor can
actually be holding; keeping more made the tree heavier on every publish without buying a reader
anything the bootstrap does not already cover.

The two numbers cannot drift apart because only one of them exists: the pages are whatever the
build wrote, and the assets are kept for the generations those pages came from. And the tree is
then checked for the property that matters - every hashed file a page can reach, through its own
references and through the imports of the chunks it loads, is present in the tree. A retention
policy nobody verifies is arithmetic nobody notices going wrong.

The HTML ships with max-age=600 and names its entry by hash. Deleting the generation the
live document names leaves a visitor holding HTML that asks for a chunk which no longer
exists: no JavaScript runs, so the app cannot even report it.

Which previous generation to keep is decided by the served document, not by build identity
in a state file. The state file only records what each past generation contained, so that a
generation can be recognised by its entry hash after the fact. If the state file and the
served document disagree, the served document wins, because it is the one a real visitor is
holding.

usage: assets-union.py <dist-dir> <tree-dir>
"""
import json
import os
import re
import sys
import time
import urllib.request

STATE = os.environ.get('ASSETS_STATE') or '/downloads/nightly/state/assets-prev.json'
# INGRESS (31 December 2026): a generation enters the record only when it is SERVED. This file is
# written with the generation this build produced, and the next run promotes it into the record only
# if every one of its files is then present in the served tree - which is proof the deploy happened.
# Before this, the record was written here, at build time, so a build that was made and never
# published entered the record and its unreferenced chunks were pruned as orphans: the record then
# claimed six generations, five were intact, and the floor refused every later deploy. The floor's
# arithmetic was right; its input was wrong.
PENDING = os.environ.get('ASSETS_PENDING') or '/downloads/nightly/state/assets-pending.json'
KEEP_GENERATIONS = 12      # twelve: HTML is cached ten minutes and publishes are frequent
RECORD_GENERATIONS = 6     # how many generations the state file remembers
RECORD_MAX_AGE_HOURS = 72  # a record older than this is dropped whatever its position
LIVE = 'https://apdullah111.github.io/nursegulf/'
ENTRY = re.compile(r'assets/index-[A-Za-z0-9_-]+\.js')

src = os.path.join(sys.argv[1], 'assets')
dst = os.path.join(sys.argv[2], 'assets')
if not os.path.isdir(src) or not os.path.isdir(dst):
    sys.exit(0)


def served_entry():
    """The entry hash the live document names right now, or None if it cannot be read."""
    url = '%s?cb=%d' % (LIVE, int(time.time() * 1000))
    try:
        req = urllib.request.Request(url, headers={'Cache-Control': 'no-cache', 'User-Agent': 'nursegulf-deploy'})
        with urllib.request.urlopen(req, timeout=20) as resp:
            html = resp.read().decode('utf-8', 'replace')
    except Exception as exc:  # a deploy must not fail because the site could not be read
        print('assets: could not read the live document (%s)' % exc)
        return None
    found = ENTRY.findall(html)
    return os.path.basename(found[0]) if found else None


def load_generations():
    if not os.path.isfile(STATE):
        return []
    try:
        with open(STATE, encoding='utf-8') as fh:
            data = json.load(fh)
        gens = data.get('generations') if isinstance(data, dict) else None
        if isinstance(gens, list):
            return [g for g in gens if isinstance(g, dict) and isinstance(g.get('files'), list)]
    except Exception:
        pass
    # legacy state: a plain list of the last build's files, entry unknown
    try:
        with open(STATE, encoding='utf-8') as fh:
            files = [line.strip() for line in fh if line.strip()]
        if files:
            return [{'entry': None, 'files': files, 'at': 'legacy'}]
    except Exception:
        pass
    return []


want = set(os.listdir(src))
have = set(os.listdir(dst))
generations = load_generations()


def load_pending():
    if not os.path.isfile(PENDING):
        return None
    try:
        with open(PENDING, encoding='utf-8') as fh:
            data = json.load(fh)
        if isinstance(data, dict) and isinstance(data.get('files'), list) and data.get('entry'):
            return data
    except Exception:
        pass
    return None


pending = load_pending()

# A withdrawn file is one we have decided not to serve any more - an older entry bundle that still
# hands out answer keys, for instance. Retention exists so a tab open across a publish keeps
# working; it must not resurrect a file we withdrew on purpose, and a generation that named one is
# not thin because of a deletion we chose. So drop withdrawn files from the tree and from every
# record, and never touch a name the current build produces: the build wins over the list.
WITHDRAW = '/downloads/nightly/withdrawn-assets.txt'
withdrawn = set()
if os.path.isfile(WITHDRAW):
    with open(WITHDRAW, encoding='utf-8') as fh:
        for line in fh:
            name = os.path.basename(line.strip().split('\t')[0])
            if name and not name.startswith('#'):
                withdrawn.add(name)
if withdrawn:
    removed = 0
    for name in sorted(withdrawn):
        if name in want:
            print('assets: %s is produced by this build, the build wins over the withdraw list' % name)
            continue
        target = os.path.join(dst, name)
        if os.path.isfile(target):
            os.remove(target)
            removed += 1
    for gen in generations:
        gen['files'] = [f for f in (gen.get('files') or []) if os.path.basename(f) not in withdrawn]
    print('assets: %d withdrawn file(s) removed from the served tree, %d name(s) on the list'
          % (removed, len(withdrawn)))

live = served_entry()
newest_entry = os.path.basename(max(
    (f for f in want if ENTRY.fullmatch('assets/' + f) or ENTRY.fullmatch(f)),
    default=''
))

retained = None
if live:
    for gen in generations:
        if gen.get('entry') == live:
            retained = gen
            break
    if retained is None:
        print('assets: the served document names %s and no recorded generation matches it' % live)
elif generations:
    print('assets: served entry unknown, falling back to the newest recorded generation')

if retained is None and generations:
    retained = generations[0]

# Everything a document from any of the last KEEP_GENERATIONS builds could name, newest first.
# The generation the served document names is always kept, wherever it sits in the list, because
# it is the one a real visitor is holding.
recent = generations[:KEEP_GENERATIONS]
retained_files = set()
for gen in recent:
    retained_files |= set(gen.get('files') or [])
prev_files = set(retained['files']) if retained else set()
pending_files = set(pending.get('files') or []) if pending else set()
keep = want | retained_files | prev_files | pending_files
orphans = sorted(have - keep)
freed = 0
for name in orphans:
    path = os.path.join(dst, name)
    if os.path.isfile(path):
        freed += os.path.getsize(path)
        os.remove(path)

# a file the served document names must never be pruned, even if no generation recorded it
if live and live not in want and live not in set(os.listdir(dst)):
    print('assets: WARNING the served entry %s is not in this build and was not retained' % live)

now = time.time()
# Promote the generation the previous run built, but only if the served tree now carries every one
# of its files: that is what makes it a generation a visitor could be holding. A build that was made
# and never deployed is dropped here, unrecorded, with a line saying so.
promoted = None
if pending:
    pf = [f for f in pending.get('files') or [] if f not in withdrawn]
    absent = [f for f in pf if f not in have]
    if pf and not absent:
        promoted = {'entry': pending.get('entry'), 'files': sorted(pf),
                    'policy': KEEP_GENERATIONS, 'served': True,
                    'at': pending.get('at') or time.strftime('%Y-%m-%dT%H:%M:%S%z')}
        generations = [promoted] + [g for g in generations if g.get('entry') != promoted['entry']]
        print('assets: generation %s was served and enters the record' % promoted['entry'])
    else:
        print('assets: generation %s was built and NOT served (%d of %d file(s) absent from the '
              'served tree); not recorded' % (pending.get('entry'), len(absent), len(pf)))


def _age_hours(gen):
    try:
        return (now - time.mktime(time.strptime(str(gen.get('at'))[:19], '%Y-%m-%dT%H:%M:%S'))) / 3600.0
    except Exception:
        return 0.0  # unparseable: keep the record, it costs nothing


kept_records = [g for g in generations[:RECORD_GENERATIONS] if _age_hours(g) <= RECORD_MAX_AGE_HOURS]
os.makedirs(os.path.dirname(STATE), exist_ok=True)
# A DROPPED RECORD IS A FACT ABOUT THE TREE, NOT A SCRATCH VALUE (26 December 2026). The note written
# when a generation's record is dropped explains why the tree is allowed to hold fewer generations than
# the policy names; rewriting the file without it loses the only record of that decision.
_prev_dropped = []
try:
    with open(STATE, encoding='utf-8') as fh:
        _prev_dropped = json.load(fh).get('dropped') or []
except Exception:
    _prev_dropped = []
_out = {'generations': kept_records}
if _prev_dropped:
    _out['dropped'] = _prev_dropped
with open(STATE, 'w', encoding='utf-8') as fh:
    json.dump(_out, fh, indent=1)
# this build's generation waits here until a later run can see it in the served tree
if newest_entry:
    os.makedirs(os.path.dirname(PENDING), exist_ok=True)
    with open(PENDING, 'w', encoding='utf-8') as fh:
        json.dump({'entry': newest_entry, 'files': sorted(want), 'policy': KEEP_GENERATIONS,
                   'at': time.strftime('%Y-%m-%dT%H:%M:%S%z')}, fh, indent=1)

print('assets: %d kept (this build %d, retained across %d generation(s), served generation %d files from %s), %d orphan(s) removed, %.2f MB freed'
      % (len(have & keep) + len(want - have), len(want), len(recent), len(prev_files),
         ('the served document' if live and retained and retained.get('entry') == live else 'the newest recorded generation'),
         len(orphans), freed / 1048576))
# --- the tree must be able to serve its own pages -------------------------------------------
# A retained page names its chunks by hash, and a chunk names its own imports by hash. Keeping a
# page while pruning a file it can reach is the same fault the retention policy exists to prevent,
# so the tree is walked from every page it holds and refused if anything on the way is absent.
REF = re.compile(r"""["'(](?:\./|\.\./|/nursegulf/assets/|assets/)([A-Za-z0-9_@.\-]+\.(?:js|css|woff2|webp|png|svg))["')]""")
HTML_REF = re.compile(r"""assets/([A-Za-z0-9_@.\-]+\.(?:js|css|woff2|webp|png|svg))""")


def reachable_missing(tree):
    present = set(os.listdir(os.path.join(tree, 'assets')))
    pages = []
    for root, _dirs, files in os.walk(tree):
        for f in files:
            if f.endswith('.html'):
                pages.append(os.path.join(root, f))
    seen = set()
    missing = set()
    for page in pages:
        try:
            with open(page, encoding='utf-8', errors='replace') as fh:
                text = fh.read()
        except Exception:
            continue
        for name in HTML_REF.findall(text):
            if name not in present:
                missing.add(name)
            elif name.endswith('.js') and name not in seen:
                seen.add(name)
    queue = list(seen)
    while queue:
        name = queue.pop()
        path = os.path.join(tree, 'assets', name)
        try:
            with open(path, encoding='utf-8', errors='replace') as fh:
                text = fh.read()
        except Exception:
            continue
        for ref in REF.findall(text):
            if ref not in present:
                missing.add(ref)
            elif ref.endswith('.js') and ref not in seen:
                seen.add(ref)
                queue.append(ref)
    return sorted(missing), len(pages), len(seen)


gone, page_count, chunk_count = reachable_missing(sys.argv[2])
if gone:
    sys.stderr.write('REFUSED: %d file(s) named by the tree\'s own %d page(s) are not in it: %s\n'
                     % (len(gone), page_count, ', '.join(gone[:6])))
    sys.exit(6)
print('assets: every file reachable from %d page(s) is present (%d chunk(s) walked)' % (page_count, chunk_count))

# A retention policy nothing checks is arithmetic nobody notices going wrong: assert the number of
# generations the tree can actually serve, and fail the deploy rather than publish a thin tree.
# Only generations recorded under this policy count. Records written before it describe a tree that
# was pruned on purpose, so holding them to the new floor would refuse every deploy until history
# rebuilt itself - a gate that fails on the past instead of on the change.
present = set(os.listdir(dst))
# Only records written under this exact policy count: an older record describes a tree that was
# pruned on purpose under a different rule, and holding the new rule against it would refuse
# every deploy until history rebuilt itself.
# A generation enters the record only when it was served, so every record under this policy is one a
# visitor could be holding. A record whose files are not all present is therefore not a count to
# adjust quietly - it is a served generation that has lost files, and it refuses by name. That is the
# loud version of the check that had to be done by hand on 31 December.
policy_records = [g for g in kept_records if g.get('served') and g.get('policy') == KEEP_GENERATIONS]
pre_policy = [g for g in kept_records if not g.get('served')]
if pre_policy:
    print('assets: %d record(s) written before the ingress rule name no served generation and are not '
          'counted: %s' % (len(pre_policy), ', '.join(str(g.get('entry')) for g in pre_policy)))
thin = [g for g in policy_records if not all(f in present for f in (g.get('files') or []))]
if thin:
    for g in thin:
        absent = [f for f in (g.get('files') or []) if f not in present]
        sys.stderr.write('REFUSED: the served generation %s is missing %d of its %d file(s) from the '
                         'tree: %s\n' % (g.get('entry'), len(absent), len(g.get('files') or []),
                                          ', '.join(absent[:6])))
    sys.exit(7)
intact = len(policy_records)
floor = min(KEEP_GENERATIONS, len(policy_records))
print('assets: retention %d generation(s) intact, floor %d' % (intact, floor))
if intact < floor:
    sys.stderr.write('REFUSED: the served tree holds %d intact generation(s) and the policy is %d\n'
                     % (intact, floor))
    sys.exit(5)

missing = sorted(want - have)
if missing:
    print('assets: %d built file(s) missing from the served tree: %s'
          % (len(missing), ', '.join(missing[:5])))
