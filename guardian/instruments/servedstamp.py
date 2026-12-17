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


def committed(repo, ref):
    """What the branch would build and what stamp it carries. built=False for a source template.

    The stamp is read whatever the outcome: a branch with no built entry still carries a
    deploy-source.json, and that stamp is the anchor the build-id comparison needs."""
    html = blob(repo, ref, 'index.html')
    stamp = _json(blob(repo, ref, 'deploy-source.json'))
    if not html or b'%BASE_URL%' in html:
        return {'ref': ref, 'built': False, 'template': bool(html), 'stamp': stamp}
    entry = entry_of(html)
    return {'ref': ref, 'built': True, 'html_sha': sha(html), 'entry': entry,
            'entry_sha': sha(blob(repo, ref, 'assets/' + entry)) if entry else None,
            'stamp': stamp}


def build_id_verdict(srv, com, short=8):
    """The branch carries a source template, so the branch-side comparison cannot run. Run the others.

    What runs, and each can fail:
      1. the served chunk's sha256 against the build-id's entry_sha256
      2. the build-id's entry_name against the entry the served page references
      3. the build-id's source_sha against the BRANCH's deploy-source.json source - the anchor the
         host's own self-consistency cannot supply, and it is available even when the branch has no
         built entry
    What cannot run: the served entry against the branch's built entry, because there is none.

    DO NOT SHORTEN THE WORD to CORROBORATED. It would erase the difference between "the branch builds
    this" and "this host's own build record matches its own bytes".
    """
    bid = srv.get('build_id') or {}
    bsrc = bid.get('source_sha')
    bentry = bid.get('entry_name')
    bsha = bid.get('entry_sha256')
    ran, could_not = [], ["served entry against the branch's built entry (the branch carries a source template)"]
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
    if cs.get('source') and bsrc:
        if cs['source'] != bsrc:
            return 'DISAGREES', ('BUILD-ID MISMATCH: the host built source %s, %s carries deploy-source %s'
                                 ' - the build on the host is not the one the branch names'
                                 % (str(bsrc)[:12], com.get('ref'), str(cs['source'])[:12]))
        ran.append('build-id source_sha against the branch deploy-source.json source')
    else:
        could_not.append('build-id source_sha against the branch deploy-source.json (one side carries no stamp)')
    return 'BUILD-ID CORROBORATED', ('BUILD-ID CORROBORATED: source %s entry %s; ran: %s; could not run: %s'
                                     % (str(bsrc)[:12], bentry, '; '.join(ran), '; '.join(could_not)))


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
        ' served stamp is the branch stamp'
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
    subprocess.run(['git', '-C', repo, 'fetch', '-q', '--depth=1', 'origin',
                    '+refs/heads/main:refs/remotes/origin/main',
                    '+refs/heads/cf-root:refs/remotes/origin/cf-root'], capture_output=True, timeout=90)
    print('servedstamp: the live comparison')
    res = check(repo)
    print('servedstamp: the same instrument on inputs it must refuse, so a green above can be trusted')
    srv, com = res['github.io'][2], committed(repo, 'origin/main')
    if com.get('built'):
        broken = dict(srv, entry='index-BgQ7sHtR.js', entry_sha='deadbeefdeadbeef')
        print('  served-entry-moved   ', verdict(broken, com)[0], '-', verdict(broken, com)[1][:150])
        broken2 = dict(srv, stamp=dict(srv.get('stamp') or {}, source='0' * 40))
        print('  stamp-source-moved   ', verdict(broken2, com)[0], '-', verdict(broken2, com)[1][:150])
        print('  no-built-entry       ', verdict(srv, {'ref': 'origin/cf-root', 'built': False})[0])
        fake = {'ref': 'origin/main', 'built': True, 'entry': 'index-BSf7purG.js', 'entry_sha': 'd6ba0efe',
                'bid': {'source_sha': 'b4ff3e053', 'built_at': '2026-12-17T10:46:37+02:00',
                        'entry_name': 'index-BgQ7sHtR.js', 'entry_sha256': '00aff1ba'},
                'unreferenced': [], 'referenced_introduced': '2026-12-17T09:25:18+02:00'}
        print('  stamp-names-other    ', tree_verdict(fake)[0], '-', tree_verdict(fake)[1][:150])
    sys.exit(1 if any(v[0] == 'DISAGREES' for v in res.values()) else 0)
