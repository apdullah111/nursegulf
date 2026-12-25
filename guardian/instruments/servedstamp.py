#!/usr/bin/env python3
"""servedstamp.py - is a deploy stamp corroborated by what the host actually serves?

A deploy stamp (/deploy-source.json) is a CLAIM the publisher writes. The entry chunk the host sends
is an OBSERVATION. When the two do not line up the observation wins, the stamp is withheld from any
report, and the disagreement is the finding. This module never repairs a stamp: a hand-written stamp
would be a second claim to prove, so the publisher makes it true or nothing does.

How the two are lined up without trusting the stamp:
  served side     the entry chunk named in the served index.html, hashed from the bytes the host sent,
                  plus the stamp and build-id the same host serves
  committed side  the entry chunk named in the branch's index.html, hashed from the blob at the tip,
                  plus the stamp committed in the same tree

Four verdicts, and the difference between them is the point:
  CORROBORATED            the served entry is the entry the branch builds, and the served stamp is the
                          branch's stamp. The stamp names a source this branch built and this host
                          serves it.
  BUILD-ID CORROBORATED   the branch carries no built entry, so the branch comparison cannot run.
                          Instead the host's own bytes are checked against the host's own build
                          record, and that record's source against the branch's deploy-source.json.
                          Added 17 Dec 2026; see build_id_verdict() for why the old early return was
                          itself the defect. Do not shorten this word to CORROBORATED.
  DISAGREES               a comparison that ran failed: the host serves a build the branch does not
                          have, carries a stamp the branch does not carry, or serves bytes its own
                          build record does not name. The stamp is withheld.
  UNCORROBORATED          nothing could be compared at all - the host could not be read, or it serves
                          no stamp and no build record. The stamp is printed as a claim, never as
                          verified, and no reader should mistake it for one.

A host that builds at deploy time can never be corroborated against its branch. That is a fact about
the host, not a pass, and it is why the build-id comparison exists: the alternative was a verdict
fixed before any byte was read, which read as a finding about the host for as long as the site exists.
"""
import hashlib
import json
import re
import subprocess
import time
import urllib.request
from datetime import datetime

UA = 'nursegulf-guardian'
ENTRY = re.compile(rb'assets/(index-[A-Za-z0-9_-]+\.js)')


def fetch(url, timeout=30):
    r = urllib.request.Request(url + ('&' if '?' in url else '?') + 'cb=%d' % int(time.time() * 1000),
                               headers={'User-Agent': UA, 'Cache-Control': 'no-cache'})
    with urllib.request.urlopen(r, timeout=timeout) as x:
        return x.read()


def sha(b):
    return hashlib.sha256(b).hexdigest() if b else None


def _json(b):
    try:
        return json.loads(b) if b else None
    except ValueError:
        return None


def blob(repo, ref, path):
    r = subprocess.run(['git', '-C', repo, 'show', '%s:%s' % (ref, path)], capture_output=True)
    return r.stdout if r.returncode == 0 else None


def entry_of(html):
    m = ENTRY.search(html or b'')
    return m.group(1).decode() if m else None


def served(base, timeout=30):
    """What this host actually sends. Every value here is an observation, none is a claim."""
    out = {'host': base}
    try:
        html = fetch(base + '/', timeout)
        out['html_sha'] = sha(html)
        out['entry'] = entry_of(html)
        out['entry_sha'] = sha(fetch(base + '/assets/' + out['entry'], timeout)) if out['entry'] else None
    except Exception as e:
        out['error'] = 'page or entry unreadable: %s' % str(e)[:70]
    try:
        out['stamp'] = _json(fetch(base + '/deploy-source.json', timeout))
    except Exception as e:
        out['stamp'] = None
        out['stamp_error'] = str(e)[:70]
    try:
        out['build_id'] = _json(fetch(base + '/build-id.json', timeout))
    except Exception:
        out['build_id'] = None
    return out


ROOTS = ('', 'public/')
# Where a branch serves from. origin/main serves the repo root; origin/cf-root is a build source whose
# SERVED root is public/, so its deploy-source.json and build-id.json sit one directory down. Reading
# only the repo root is how this instrument concluded, for ten ledger rows, that cf-root carried no
# stamp at all: both files were there the whole time, at public/deploy-source.json and
# public/build-id.json. Corrected 17 Dec 2026 after the deploy lane named the path.


def _refresh(repo, ref):
    """Bring the ref up to date before judging against it, and return the sha actually compared.

    A verdict computed against a stale ref is a false finding: the deploy lane's first run of this
    check reported github.io DISAGREES quoting a sha hours behind what the host served, and the host
    was right. Best effort - if the fetch fails the line still names the sha that was used."""
    branch = ref.split('/', 1)[1] if '/' in ref else ref
    try:
        subprocess.run(['git', '-C', repo, 'fetch', '-q', '--depth=1', 'origin',
                        '+refs/heads/%s:refs/remotes/%s' % (branch, ref)],
                       capture_output=True, timeout=120)
    except Exception:
        pass
    r = subprocess.run(['git', '-C', repo, 'rev-parse', '--short', ref],
                       capture_output=True, text=True)
    return r.stdout.strip() or '?'


def served_root(repo, ref):
    """The directory this branch serves from: the one that carries its deploy stamp or build record.

    THE SAME DISTINCTION APPLIES TO EVERY FILE A CHECK READS FROM A HOST, not only to the stamps.
    17 December 2026: /documents/state.json answers 200 on github.io and 404 on pages.dev, and it is
    not a defect on either - github.io serves main's REPO ROOT, so the collector's record at
    documents/state.json is published as a side effect, while pages.dev serves cf-root's public/ and
    that file sits outside it. So a check that reads a served file must name the host it read, and
    must not treat one host's 200 as proof that both serve it. Two consequences worth stating: a
    missing file on one host is evidence about the served root before it is evidence about the file,
    and a file found on one host only cannot be used to corroborate the other.
    """
    for root in ROOTS:
        if (blob(repo, ref, root + 'deploy-source.json') is not None
                or blob(repo, ref, root + 'build-id.json') is not None):
            return root
    return ''


def committed(repo, ref):
    """What the branch would build and what stamp it carries. built=False for a source template.

    The stamp and the build record are read whatever the outcome: a branch with no built entry still
    commits both, and they are the anchor the build-id comparison needs."""
    tip = _refresh(repo, ref)
    root = served_root(repo, ref)
    html = blob(repo, ref, root + 'index.html')
    stamp = _json(blob(repo, ref, root + 'deploy-source.json'))
    bid = _json(blob(repo, ref, root + 'build-id.json'))
    base = {'ref': ref, 'tip': tip, 'root': root, 'repo': repo, 'stamp': stamp, 'build_id': bid}
    if not html or b'%BASE_URL%' in html:
        return dict(base, built=False, template=bool(html))
    entry = entry_of(html)
    return dict(base, built=True, html_sha=sha(html), entry=entry,
                entry_sha=sha(blob(repo, ref, root + 'assets/' + entry)) if entry else None)


def build_id_verdict(srv, com, short=8):
    """The branch commits no built entry, so the branch-side comparison cannot run. Run the others.

    What runs, and each can fail:
      1. the served chunk's sha256 against the build-id's entry_sha256
      2. the build-id's entry_name against the entry the served page references
      3. the build-id's source_sha against the BRANCH's deploy-source.json source - the external
         anchor, read from the branch's served root (public/ on cf-root, the repo root on main)
      4. the served chunk's sha256 against the BRANCH's committed build-id entry_sha256, when that
         record describes the source the branch's stamp names: a git-anchored byte record, so a host
         that rewrote both of its own files still has to match what was committed
    What cannot run: the served entry against the branch's built entry, because the branch commits
    none (cf-root builds index.html and assets at deploy time; neither is in the tree).

    DO NOT SHORTEN THE WORD to CORROBORATED. It would erase the difference between "the branch builds
    this" and "this host's build record matches its own bytes". The two hosts do not run the same set
    of comparisons - github.io runs the branch-tree comparison, this host runs the build-record ones -
    so the line names every comparison that ran, and how many.
    """
    bid = srv.get('build_id') or {}
    bsrc = bid.get('source_sha')
    bentry = bid.get('entry_name')
    bsha = bid.get('entry_sha256')
    ref, tip, root = com.get('ref'), com.get('tip'), com.get('root') or ''
    where = '%s %s %s' % (ref, tip, root or 'repo root')
    ran, could_not = [], ["served entry against the branch's built entry (%s commits no built %sindex.html)"
                          % (ref, root)]
    if srv.get('error'):
        return 'UNCORROBORATED', ('stamp %s written %s NOT CORROBORATED: the host could not be read (%s),'
                                  ' so no comparison ran' % (str((srv.get('stamp') or {}).get('source'))[:12],
                                                             (srv.get('stamp') or {}).get('written_at'), srv['error']))
    if not bid:
        return 'UNCORROBORATED', ('stamp %s written %s NOT CORROBORATED: the host serves no build-id.json,'
                                  ' so its own build record cannot be compared with its own bytes; served'
                                  ' entry %s %s' % (str((srv.get('stamp') or {}).get('source'))[:12],
                                                    (srv.get('stamp') or {}).get('written_at'),
                                                    srv.get('entry'), str(srv.get('entry_sha'))[:short]))
    if not bsha or not srv.get('entry_sha'):
        return 'DISAGREES', ('BUILD-ID: entry_sha256 or the served entry hash is missing, so the served'
                             ' bytes cannot be tied to the build record; the stamp is withheld')
    if srv['entry_sha'] != bsha:
        return 'DISAGREES', ('BUILD-ID MISMATCH: the served chunk %s %s is not the entry the build'
                             ' recorded (%s %s); the host is serving bytes its own build did not name'
                             % (srv.get('entry'), srv['entry_sha'][:short], bentry, bsha[:short]))
    ran.append('served chunk hash against build-id entry_sha256')
    if bentry and srv.get('entry') and not str(bentry).endswith(str(srv.get('entry'))):
        return 'DISAGREES', ('BUILD-ID MISMATCH: the page references %s while the build recorded %s'
                             % (srv.get('entry'), bentry))
    ran.append('build-id entry_name against the entry the served page references')
    cs = com.get('stamp') or {}
    cbid = com.get('build_id') or {}
    if cs.get('source') and bsrc:
        if cs['source'] != bsrc:
            return 'DISAGREES', ('BUILD-ID MISMATCH: the host built source %s, %s carries deploy-source %s'
                                 ' - the build on the host is not the one the branch names'
                                 % (str(bsrc)[:12], where, str(cs['source'])[:12]))
        ran.append('build-id source_sha against the branch deploy-source.json source')
    else:
        could_not.append('build-id source_sha against the branch deploy-source.json (%s carries no stamp)'
                         % where)
    # 5. 18 Dec 2026, main's suggestion: the build record now carries build_commit, the commit the
    # host built from. It separates a build made by a publish from a build made by a carry push -
    # the case that produced the DISAGREES rows of 17 Dec - and it can fail two ways: the branch may
    # not contain the commit at all, or the deploy-source committed AT that commit may name a
    # different source than the build record does. A commit this shallow clone has not fetched is
    # NOT a disagreement: fetch it first, and if it still cannot be read, say so as could-not-run.
    bcommit = bid.get('build_commit')
    repo = com.get('repo')
    if bcommit and repo:
        known = subprocess.run(['git', '-C', repo, 'cat-file', '-e', '%s^{commit}' % bcommit],
                               capture_output=True)
        if known.returncode != 0:
            subprocess.run(['git', '-C', repo, 'fetch', '-q', '--depth=1', 'origin', bcommit],
                           capture_output=True, timeout=120)
            known = subprocess.run(['git', '-C', repo, 'cat-file', '-e', '%s^{commit}' % bcommit],
                                   capture_output=True)
        if known.returncode != 0:
            could_not.append('build_commit %s against the branch (this clone does not have that'
                             ' commit and could not fetch it)' % str(bcommit)[:12])
        else:
            cds = _json(blob(repo, bcommit, root + 'deploy-source.json')) or {}
            if cds.get('source') and bsrc and cds['source'] != bsrc:
                return 'DISAGREES', ('BUILD-ID MISMATCH: the build record names source %s but the'
                                     ' commit it says it was built from (%s) carries deploy-source %s'
                                     ' - the host built one source and stamped another'
                                     % (str(bsrc)[:12], str(bcommit)[:12], str(cds['source'])[:12]))
            ran.append('build_commit %s against the branch and the deploy-source committed at it'
                       % str(bcommit)[:12])
    else:
        could_not.append('build_commit against the branch (the build record carries no build_commit)')
    if cbid.get('entry_sha256') and cs.get('source') and cbid.get('source_sha') == cs.get('source'):
        if not str(srv['entry_sha']).startswith(str(cbid['entry_sha256'])):
            return 'DISAGREES', ('BUILD-ID MISMATCH: the served chunk %s %s is not the entry the branch'
                                 ' committed build record names (%s %s) at %s - the host is serving bytes'
                                 ' the committed record does not have'
                                 % (srv.get('entry'), str(srv['entry_sha'])[:short],
                                    cbid.get('entry_name'), str(cbid['entry_sha256'])[:short], where))
        ran.append('served chunk hash against the branch committed build-id entry_sha256')
    else:
        could_not.append('served chunk hash against the branch committed build-id (no committed record'
                         ' for the source the branch stamp names)')
    return 'BUILD-ID CORROBORATED', ('BUILD-ID CORROBORATED: source %s entry %s; compared against %s;'
                                     ' ran %d: %s; could not run: %s'
                                     % (str(bsrc)[:12], bentry, where, len(ran), '; '.join(ran),
                                        '; '.join(could_not)))


def verdict(srv, com, short=8, t=None):
    """(state, line). The line is safe to print: it never states a withheld stamp as fact.

    A tree that contradicts itself withholds the stamp whatever the served bytes say, because a stamp
    naming a source whose build output the tree does not reference is not describing what is served."""
    st = srv.get('stamp') or {}
    src, written = st.get('source'), st.get('written_at')
    if t is not None:
        tstate, tline = tree_verdict(t, short)
        if tstate == 'CONTRADICTS ITSELF':
            return 'DISAGREES', 'STAMP WITHHELD: %s (stamp claims %s written %s)' % (tline, str(src)[:12], written)
    st = srv.get('stamp') or {}
    src, written = st.get('source'), st.get('written_at')
    if srv.get('error'):
        return 'UNCORROBORATED', 'stamp %s written %s NOT CORROBORATED: %s' % (
            str(src)[:12], written, srv['error'])
    if not com.get('built'):
        # 17 Dec 2026: this used to return UNCORROBORATED here, before reading a single served byte.
        # pages.dev is compared against origin/cf-root, whose index.html carries %BASE_URL% and so
        # has no built entry; the verdict was therefore fixed on every cycle since the field existed,
        # ten rows of ten. A verdict assigned before the evidence is the defect, so the comparisons
        # that ARE available run here, under their own word.
        return build_id_verdict(srv, com, short)
    if not src:
        return 'UNCORROBORATED', 'no stamp served; the served entry is %s %s' % (
            srv.get('entry'), str(srv.get('entry_sha'))[:short])
    if srv.get('entry_sha') != com.get('entry_sha'):
        return 'DISAGREES', (
            'STAMP WITHHELD: the stamp declares %s written %s, the served entry is %s %s, %s builds %s %s'
            ' - they disagree, so the observation is quoted and the stamp is not'
            % (str(src)[:12], written, srv.get('entry'), str(srv.get('entry_sha'))[:short],
               com.get('ref'), com.get('entry'), str(com.get('entry_sha'))[:short]))
    cs = com.get('stamp') or {}
    if (cs.get('source'), cs.get('written_at')) != (src, written):
        return 'DISAGREES', (
            'STAMP WITHHELD: the host serves a stamp declaring %s written %s, %s carries %s written %s'
            ' - they disagree, so the served stamp does not describe the branch that is being served'
            % (str(src)[:12], written, com.get('ref'), str(cs.get('source'))[:12], cs.get('written_at')))
    return 'CORROBORATED', (
        'stamp %s written %s CORROBORATED: the served entry %s %s is the entry %s builds, and the'
        ' served stamp is the branch stamp; ran 2: served entry hash against the branch built entry,'
        ' served stamp against the branch stamp'
        % (str(src)[:12], written, srv.get('entry'), str(srv.get('entry_sha'))[:short], com.get('ref')))


HOSTS = (('pages.dev', 'https://nursegulf.pages.dev', 'origin/cf-root'),
         ('github.io', 'https://apdullah111.github.io/nursegulf', 'origin/main'))

ENTRY_FILE = re.compile(r'^assets/index-[A-Za-z0-9_-]+\.js$')
_DEEPENED = set()


def _ensure_history(repo, ref, depth=400):
    """A depth-1 clone reports the graft commit as the last change to every path, which would date
    every chunk at the same minute and hide exactly the ordering this check needs."""
    if (repo, ref) in _DEEPENED:
        return
    branch = ref.split('/', 1)[1] if '/' in ref else ref
    subprocess.run(['git', '-C', repo, 'fetch', '-q', '--depth=%d' % depth, 'origin',
                    '+refs/heads/%s:refs/remotes/%s' % (branch, ref)], capture_output=True, timeout=180)
    _DEEPENED.add((repo, ref))


def _when(s):
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00'))
    except Exception:
        return None


def tree(repo, ref):
    """The committed tree's own account of itself: what it says it built, and what its pages reference.

    This is the check that needs no second host and no served comparison, and it catches the case
    served-versus-committed cannot: a build whose assets landed while the pages that reference them
    did not, so the tree carries a source stamp and an entry chunk that nothing on the site points at.
    On 17 Dec 2026 github.io was exactly that for the whole window between the two halves of a publish."""
    html = blob(repo, ref, 'index.html')
    if not html or b'%BASE_URL%' in html:
        return {'ref': ref, 'built': False}
    _ensure_history(repo, ref)
    bid = _json(blob(repo, ref, 'build-id.json')) or {}
    entry = entry_of(html)
    out = {'ref': ref, 'built': True, 'bid': bid, 'entry': entry,
           'entry_sha': sha(blob(repo, ref, 'assets/' + entry)) if entry else None}
    allf = subprocess.run(['git', '-C', repo, 'ls-tree', '-r', '--name-only', ref],
                          capture_output=True, text=True).stdout.split()
    entries = [p for p in allf if ENTRY_FILE.match(p)]
    unreferenced = []
    for p in entries:
        name = p.rsplit('/', 1)[-1]
        hits = subprocess.run(['git', '-C', repo, 'grep', '-l', name, ref, '--', '*.html'],
                              capture_output=True, text=True).stdout.split()
        if hits:
            continue
        at = subprocess.run(['git', '-C', repo, 'log', '-1', '--format=%cI', ref, '--', p],
                            capture_output=True, text=True).stdout.strip()
        unreferenced.append({'name': name, 'sha': sha(blob(repo, ref, p)), 'introduced': at})
    ref_at = subprocess.run(['git', '-C', repo, 'log', '-1', '--format=%cI', ref, '--', 'assets/' + str(entry)],
                            capture_output=True, text=True).stdout.strip()
    out['referenced_introduced'] = ref_at
    out['unreferenced'] = unreferenced
    return out


def tree_verdict(t, short=8):
    """(state, line) for the committed tree alone. No host and no stamp-vs-entry comparison needed."""
    if not t.get('built'):
        return 'NOT-BUILT', ('%s carries no built index.html (a source template), so the tree cannot be'
                             ' checked against itself' % t.get('ref'))
    bid = t.get('bid') or {}
    src, built_at = bid.get('source_sha'), bid.get('built_at')
    name, dsha = bid.get('entry_name'), bid.get('entry_sha256')
    ref_entry, ref_sha = t.get('entry'), t.get('entry_sha')
    newer = []
    ref_when = _when(t.get('referenced_introduced'))
    for u in t.get('unreferenced') or []:
        uw = _when(u.get('introduced'))
        if uw and ref_when and uw > ref_when:
            newer.append(u)
    if name:
        # build-id.json may name the entry with its path ("assets/index-X.js") while index.html is
        # read as a basename; compare the basename on both sides or a correct tree reads as a
        # contradiction. This fired on the first live run of the positive control at 11:33 Cairo,
        # on a tree whose entry_name and index.html reference were the same file.
        if name.rsplit('/', 1)[-1] != ref_entry:
            return 'CONTRADICTS ITSELF', (
                'the build stamp names %s but index.html references %s - the tree does not serve the'
                ' build it says it made' % (name, ref_entry))
        if dsha and not str(ref_sha).startswith(dsha):
            return 'CONTRADICTS ITSELF', (
                'the build stamp declares %s %s but the blob hashes %s'
                % (name, str(dsha)[:short], str(ref_sha)[:short]))
        return 'SELF-CONSISTENT', (
            'build-id.json names %s %s and index.html references it, and the blob hashes to the declared'
            ' sha256' % (name, str(dsha)[:short] if dsha else ''))
    if newer:
        u = sorted(newer, key=lambda x: x['introduced'])[-1]
        return 'CONTRADICTS ITSELF', (
            'index.html references %s %s (introduced %s) while the tree also carries %s %s, introduced %s,'
            ' that no page references - the assets half landed and the pages half did not; and the stamp'
            ' names source %s with no entry, so nothing in this tree ties that source to the chunk it serves'
            % (ref_entry, str(ref_sha)[:short], t.get('referenced_introduced'), u['name'],
               str(u['sha'])[:short], u['introduced'], str(src)[:12]))
    return 'UNSTAMPED', (
        'build-id.json names source %s built %s and no entry, so the tree cannot be checked against'
        ' itself; index.html references %s %s and nothing newer is unreferenced'
        % (str(src)[:12], built_at, ref_entry, str(ref_sha)[:short]))


def check(repo, hosts=HOSTS, quiet=False):
    """{host: (state, line, served_record)} for every host. One call, one place that decides."""
    out = {}
    for name, base, ref in hosts:
        srv = served(base)
        com = committed(repo, ref)
        t = tree(repo, ref)
        state, line = verdict(srv, com, t=t)
        out[name] = (state, line, srv, t)
        if not quiet:
            print('  %-10s %s' % (name, line))
            print('  %-10s tree: %s' % ('', tree_verdict(t)[1]))
    return out


if __name__ == '__main__':
    import os
    import sys
    repo = next((c for c in ('/tmp/ngrepo', '/tmp/guardian') if os.path.isdir(os.path.join(c, '.git'))), '/tmp/ngrepo')
    print('servedstamp: the live comparison')
    res = check(repo)
    print('servedstamp: the same instrument on inputs it must refuse, so a green above can be trusted')
    # Every comparison that can run is shown failing here, on the live served bytes and the live
    # committed files: a comparison that has never been seen to say no is not evidence when it says yes.
    bad = []
    srv, com = res['github.io'][2], committed(repo, 'origin/main')
    if com.get('built'):
        broken = dict(srv, entry='index-BgQ7sHtR.js', entry_sha='deadbeefdeadbeef')
        st, line = verdict(broken, com)
        print('  served-entry-moved    %s - %s' % (st, line[:150]))
        bad += [] if st == 'DISAGREES' else ['served-entry-moved']
        broken2 = dict(srv, stamp=dict(srv.get('stamp') or {}, source='0' * 40))
        st, line = verdict(broken2, com)
        print('  stamp-source-moved    %s - %s' % (st, line[:150]))
        bad += [] if st == 'DISAGREES' else ['stamp-source-moved']
        fake = {'ref': 'origin/main', 'built': True, 'entry': 'index-BSf7purG.js', 'entry_sha': 'd6ba0efe',
                'bid': {'source_sha': 'b4ff3e053', 'built_at': '2026-12-17T10:46:37+02:00',
                        'entry_name': 'index-BgQ7sHtR.js', 'entry_sha256': '00aff1ba'},
                'unreferenced': [], 'referenced_introduced': '2026-12-17T09:25:18+02:00'}
        st, line = tree_verdict(fake)
        print('  stamp-names-other     %s - %s' % (st, line[:150]))
        bad += [] if st == 'CONTRADICTS ITSELF' else ['stamp-names-other']
    srvp = res['pages.dev'][2]
    comp = committed(repo, 'origin/cf-root')
    root = comp.get('root') or ''
    real = blob

    def _forced(path, mutate):
        # synthesize when the branch carries no such file at all: cf-root does not commit a
        # public/build-id.json on every ref, and a control that silently does nothing because the
        # real file is absent is a control that proves nothing (18 Dec).
        def b(r, ref, p):
            raw = real(r, ref, p)
            if p != path:
                return raw
            d = json.loads(raw) if raw else {}
            mutate(d)
            return json.dumps(d).encode()
        return b

    forced = (
        ('branch-stamp-moved   ', root + 'deploy-source.json',
         lambda d: d.__setitem__('source', 'f' * 40), 'DISAGREES'),
        # comparison 4 only runs when the branch's build record names the source the branch stamp
        # names, so this control makes the record coherent first and then moves its bytes: a
        # control that forces an input the live comparison would skip proves nothing (18 Dec).
        ('branch-bytes-moved   ', root + 'build-id.json',
         lambda d: (d.__setitem__('source_sha', (comp.get('stamp') or {}).get('source')),
                    d.__setitem__('entry_sha256', 'deadbeef' * 8)), 'DISAGREES'),
        ('no-build-record      ', None, None, 'UNCORROBORATED'),
    )
    # 18 Dec: the build_commit comparison must be seen failing too, so a build record that names a
    # source the commit it was built from does not carry is shown as DISAGREES on the live bytes.
    bc = (srvp.get('build_id') or {}).get('build_commit')

    def _forced_commit(commit):
        def b(r, ref, p):
            raw = real(r, ref, p)
            if ref == commit and p.endswith('deploy-source.json') and raw:
                d = json.loads(raw)
                d['source'] = 'f' * 40
                return json.dumps(d).encode()
            return raw
        return b

    if bc:
        globals()['blob'] = _forced_commit(bc)
        st, line = verdict(srvp, committed(repo, 'origin/cf-root'))
        globals()['blob'] = real
        print('  build-commit-moved    %s - %s' % (st, line[:150]))
        bad += [] if st == 'DISAGREES' else ['build-commit-moved']
    for label, path, mutate, want in forced:
        if path:
            globals()['blob'] = _forced(path, mutate)
            st, line = verdict(srvp, committed(repo, 'origin/cf-root'))
            globals()['blob'] = real
        else:
            st, line = verdict(dict(srvp, build_id=None), comp)
        print('  %s %s - %s' % (label, st, line[:150]))
        bad += [] if st == want else [label.strip()]
    if bad:
        print('  THE INSTRUMENT FAILED ITS OWN CONTROLS: %s' % ', '.join(bad))
    sys.exit(1 if (bad or any(v[0] == 'DISAGREES' for v in res.values())) else 0)
