#!/usr/bin/env python3
"""A document the publisher still serves must not fail the build for want of a copy we hold.

The red case is 1 January 2027, documents-recheck run 53140400484:

    probe: 67 documents in 80s, 63 answered 200
    1 rows are ok but have no file: ['sa-scfhs-defer-withdraw']

The publisher answered 200 with sha256 343dde60..., exactly the hash on record, and the bytes were
in files/quarantine the whole time. The row had gone missing the day before, so emit had moved its
file out of the site; the fetch stage treats a recorded sha256 as "already mirrored" and never
looked at it again; and when the probe said ok, emit logged the row as restored and then failed
its own assertion, because nothing put the bytes back.

This test builds that state and asserts four things about what comes out:

  1. emit exits 0 - the sweep goes green;
  2. the row is ok, with a download;
  3. the served file exists and is the bytes on record;
  4. the guard is NOT relaxed - the same row with no copy anywhere still fails the build, so the
     assertion that caught this is still the assertion that catches it.

Plus the fetch stage's own question, asserted directly: a row needs its bytes when there is no
hash, when the hash is on record and neither the served file nor a cached body exists; and not
when either copy is there, or when the row is retired.

Run: python3 scripts/documents-restore-test.py
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE) if os.path.basename(HERE) == 'scripts' else HERE
BUILD = os.path.join(ROOT, 'documents', 'build.py')

URL = 'http://example.invalid/defer.pdf'
OLD = '2026-12-31T11:34:24+00:00'
NOW = '2027-01-01T12:40:00+00:00'
BODY = b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Size 1>>\nstartxref\n0\n%%EOF\n'
# the hash has to be the body's own: the restore is guarded by it, which is the point of the fix
SHA = hashlib.sha256(BODY).hexdigest()


def setup(tmp, with_quarantine):
    doc = os.path.join(tmp, 'documents')
    os.makedirs(os.path.join(doc, 'files'))
    os.makedirs(os.path.join(doc, 'cache', 'bodies'))
    shutil.copy(BUILD, os.path.join(doc, 'build.py'))
    catalog = dict(documents=[dict(id='t', pathway='snle', step=1, step_title='', format='pdf-read',
                                   url=URL, title='Deferral request', section='forms',
                                   filename='defer.pdf', authority='SCFHS')], notices=[], pages=[])
    json.dump(catalog, open(os.path.join(doc, 'catalog.json'), 'w'))
    state = dict(documents={URL: dict(sha256=SHA, bytes=len(BODY), ct='application/pdf', kind='pdf',
                                      first_seen=OLD, last_verified=OLD, status='missing',
                                      fail_count=0, file=None, missing_at=OLD,
                                      last_mirror=OLD, last_mirror_status=404)},
                 pages={}, version=1, notice_hash=None, last_emit=None)
    json.dump(state, open(os.path.join(doc, 'state.json'), 'w'))
    json.dump(dict(at=NOW, documents={URL: dict(first='ok', status=200, sha256=SHA, kind='pdf',
                                                size=len(BODY))}, notices={}),
              open(os.path.join(doc, 'cache', 'probe.json'), 'w'))
    if with_quarantine:
        q = os.path.join(doc, 'files', 'quarantine')
        os.makedirs(q)
        open(os.path.join(q, SHA[:16] + '.pdf'), 'wb').write(BODY)
    return doc


def run_emit(doc):
    return subprocess.run([sys.executable, 'build.py', 'emit'], cwd=doc, capture_output=True, text=True)


def row_of(doc):
    man = json.load(open(os.path.join(doc, 'manifest.json')))
    return [e for e in man['documents'] if e['url'] == URL][0]


DRIVER = """import hashlib, importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location('b', 'build.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
body = open('served.bin', 'rb').read()

def fake(url, relaxed=False, **kw):
    open('served-out.pdf', 'wb').write(body)
    return dict(status=200, sha256=hashlib.sha256(body).hexdigest(), size=len(body),
                ct='application/pdf', kind='pdf', _body=os.path.abspath('served-out.pdf'), tls=None)

b.fetch = fake
b.stage_fetch(1)
row = json.load(open('state.json'))['documents'][%r]
print(json.dumps(dict(sha256=row.get('sha256'), status=row.get('status'))))
"""


def main():
    bad = 0
    tmp = tempfile.mkdtemp(prefix='docrestore-')
    try:
        # 1-3: the bytes are in quarantine and the publisher confirms them
        doc = setup(tmp, with_quarantine=True)
        r = run_emit(doc)
        man_path = os.path.join(doc, 'manifest.json')
        if r.returncode != 0:
            print('FAIL: emit refused the row it can restore:', (r.stderr or r.stdout)[-300:].strip())
            bad += 1
        elif not os.path.exists(man_path):
            print('FAIL: emit exited 0 but wrote no manifest')
            bad += 1
        else:
            print('ok    emit exits 0 on a row whose bytes are in quarantine')
            row = row_of(doc)
            if row['status'] == 'ok' and row.get('download'):
                print(f"ok    the row is ok with a download ({row['download']})")
            else:
                print(f"FAIL: row came out status {row['status']!r} download {row.get('download')!r}")
                bad += 1
            served = os.path.join(doc, 'files', SHA[:16] + '.pdf')
            if os.path.exists(served) and open(served, 'rb').read() == BODY:
                print('ok    the served file exists and is the bytes on record')
            else:
                print('FAIL: the served file is missing or is not the recorded bytes')
                bad += 1

        # 4: the guard is not relaxed - no copy anywhere still fails the build
        tmp2 = tempfile.mkdtemp(prefix='docrestore-none-')
        try:
            doc2 = setup(tmp2, with_quarantine=False)
            r2 = run_emit(doc2)
            text = (r2.stderr or '') + (r2.stdout or '')
            if r2.returncode != 0 and 'rows are ok but have no file' in text:
                print('ok    guard intact: an ok row with no file anywhere still fails the build')
            else:
                print(f'FAIL: an ok row with no bytes did not fail the build (exit {r2.returncode})')
                bad += 1
        finally:
            shutil.rmtree(tmp2, ignore_errors=True)

        # the fetch stage's question, asserted directly
        sys.path.insert(0, doc)
        import importlib.util
        spec = importlib.util.spec_from_file_location('docbuild', os.path.join(doc, 'build.py'))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        probe_dir = tempfile.mkdtemp(prefix='docrestore-needs-')
        try:
            mod.FILES = os.path.join(probe_dir, 'files')
            mod.CACHE = os.path.join(probe_dir, 'cache')
            os.makedirs(mod.FILES)
            os.makedirs(os.path.join(mod.CACHE, 'bodies'))
            if not hasattr(mod, 'needs_bytes'):
                print('FAIL: build.py has no needs_bytes - the fetch stage still treats a recorded hash as bytes on disk')
                bad += 1

            def check(name, rec, want):
                nonlocal bad
                if not hasattr(mod, 'needs_bytes'):
                    return
                got = mod.needs_bytes(rec)
                if got != want:
                    print(f'FAIL: needs_bytes({name}) = {got}, wanted {want}')
                    bad += 1
                else:
                    print(f'ok    needs_bytes: {name} -> {got}')

            served_p = os.path.join(mod.FILES, SHA[:16] + '.pdf')
            cached_p = os.path.join(mod.CACHE, 'bodies', SHA + '.pdf')
            check('no hash at all', {}, True)
            # the failing row: a hash on record and nothing stored anywhere
            check('hash on record, nothing stored', dict(sha256=SHA, status='missing'), True)
            open(served_p, 'wb').write(BODY)
            check('hash on record, served file present', dict(sha256=SHA), False)
            os.remove(served_p)
            open(cached_p, 'wb').write(BODY)
            check('hash on record, cached body present', dict(sha256=SHA), False)
            os.remove(cached_p)
            check('retired row', dict(sha256=SHA, status='retired'), False)
        finally:
            shutil.rmtree(probe_dir, ignore_errors=True)
        # 5: the fetch stage may now re-fetch a row it used to skip, so it must not turn that into an
        # adoption. The confirmation path owns a changed hash: emit quarantines the served copy and
        # only adopts it once two sweeps agree.
        for label, body, want_ok in (
                ('the publisher serves different bytes', b'%PDF-1.4\n% something else\n', False),
                ('the publisher serves the same bytes', BODY, True)):
            tmp3 = tempfile.mkdtemp(prefix='docrestore-adopt-')
            try:
                doc3 = setup(tmp3, with_quarantine=False)
                open(os.path.join(doc3, 'served.bin'), 'wb').write(body)
                open(os.path.join(doc3, '_drive.py'), 'w').write(DRIVER % URL)
                r3 = subprocess.run([sys.executable, '_drive.py'], cwd=doc3, capture_output=True, text=True)
                try:
                    got = json.loads(r3.stdout.strip().splitlines()[-1])
                except Exception:
                    print(f'FAIL: fetch stage driver did not report ({label}):', (r3.stderr or r3.stdout)[-300:].strip())
                    bad += 1
                    continue
                if got['sha256'] != SHA:
                    print(f"FAIL: {label}: the record's hash was overwritten to {got['sha256'][:12]}...")
                    bad += 1
                elif want_ok and got['status'] != 'ok':
                    print(f"FAIL: {label}: row did not go ok ({got['status']!r})")
                    bad += 1
                elif not want_ok and got['status'] == 'ok':
                    print(f'FAIL: {label}: the fetch stage adopted a new hash without confirmation')
                    bad += 1
                else:
                    print(f'ok    fetch stage, {label}: hash on record kept, status {got["status"]!r}')
            finally:
                shutil.rmtree(tmp3, ignore_errors=True)

    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print('documents-restore-test:', 'PASS' if bad == 0 else f'FAIL ({bad})')
    return 0 if bad == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
