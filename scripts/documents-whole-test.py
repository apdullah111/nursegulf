#!/usr/bin/env python3
"""A check date must not outlive the file it describes.

The red case is Zagazig's guide: a PDF fetched short on 8 December (801,934 bytes of
1,106,843), stored, and then held for two weeks by conditional 304s. Every sweep reached the
URL, so the row printed a fresh "Checked" date, and every sweep re-read the same bytes - a file
with a %PDF header, no cross-reference table and no trailer. A reader who clicked it got a viewer
that could not open it.

This test does not ask whether pdf_is_whole exists. It builds a whole PDF, cuts the tail off it,
puts the truncated file where the site serves files from, tells the collector's own emit stage
that the probe came back 200 ok, and asserts two things about what comes out:

  1. the row is NOT ok, and
  2. the row's last_verified is EXACTLY what it was before the emit - no fresh date on a broken file.

Run: python3 scripts/documents-whole-test.py
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, 'documents', 'build.py') if os.path.basename(HERE) != 'documents' else os.path.join(HERE, 'build.py')
ROOT = os.path.dirname(HERE) if os.path.basename(HERE) == 'scripts' else os.path.dirname(HERE)
BUILD = os.path.join(ROOT, 'documents', 'build.py')

WHOLE = (b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n'
         b'xref\n0 2\n0000000000 65535 f \n0000000009 00000 n \n'
         b'trailer<</Size 2/Root 1 0 R>>\nstartxref\n120\n%%EOF\n')
TRUNCATED = WHOLE[:int(len(WHOLE) * 0.6)]          # a short read: header survives, tail does not

OLD_DATE = '2026-12-08T13:34:08+00:00'
URL = 'http://example.invalid/guide.pdf'
SHA = 'a' * 64


def run():
    tmp = tempfile.mkdtemp(prefix='docwhole-')
    try:
        doc = os.path.join(tmp, 'documents')
        os.makedirs(os.path.join(doc, 'files'))
        os.makedirs(os.path.join(doc, 'cache'))
        shutil.copy(BUILD, os.path.join(doc, 'build.py'))
        catalog = dict(documents=[dict(id='t', pathway='nclex', step=1, step_title='', format='pdf-read',
                                       url=URL, title='Truncated guide', section='forms')], notices=[], pages=[])
        json.dump(catalog, open(os.path.join(doc, 'catalog.json'), 'w'))
        state = dict(documents={URL: dict(sha256=SHA, bytes=len(TRUNCATED), ct='application/pdf', kind='pdf',
                                          first_seen=OLD_DATE, last_verified=OLD_DATE, status='ok',
                                          fail_count=0, file=SHA[:16] + '.pdf', last_mirror=OLD_DATE,
                                          last_mirror_status=200)},
                     pages={}, version=1, notice_hash=None, last_emit=None)
        json.dump(state, open(os.path.join(doc, 'state.json'), 'w'))
        # the probe reached the URL and got 200 ok, exactly as it does on a 304 for a stored copy
        json.dump(dict(at='2026-12-21T09:00:00+00:00', documents={URL: dict(first='ok', status=200, sha256=SHA,
                                                                           kind='pdf', size=len(TRUNCATED))},
                       notices={}),
                  open(os.path.join(doc, 'cache', 'probe.json'), 'w'))
        open(os.path.join(doc, 'files', SHA[:16] + '.pdf'), 'wb').write(TRUNCATED)

        r = subprocess.run([sys.executable, 'build.py', 'emit'], cwd=doc, capture_output=True, text=True)
        if r.returncode != 0:
            print('FAIL: emit refused to run:', (r.stderr or r.stdout)[-400:])
            return 1
        man = json.load(open(os.path.join(doc, 'manifest.json')))
        row = [e for e in man['documents'] if e['url'] == URL][0]
        bad = 0
        if row['status'] == 'ok':
            print('FAIL: a stored copy with no trailer and no startxref came out status ok')
            bad += 1
        else:
            print(f"ok    the truncated copy is NOT ok (status {row['status']!r})")
        if row.get('last_verified') != OLD_DATE:
            print(f"FAIL: the broken file was re-dated {row.get('last_verified')!r} (was {OLD_DATE!r})")
            bad += 1
        else:
            print('ok    the broken file kept its old date instead of gaining a fresh one')

        # the control: the same row with a WHOLE file must come out ok and dated
        state = json.load(open(os.path.join(doc, 'state.json')))
        state['documents'][URL]['status'] = 'ok'
        json.dump(state, open(os.path.join(doc, 'state.json'), 'w'))
        open(os.path.join(doc, 'files', SHA[:16] + '.pdf'), 'wb').write(WHOLE)
        json.dump(dict(at='2026-12-21T10:00:00+00:00', documents={URL: dict(first='ok', status=200, sha256=SHA,
                                                                           kind='pdf', size=len(WHOLE))},
                       notices={}),
                  open(os.path.join(doc, 'cache', 'probe.json'), 'w'))
        r = subprocess.run([sys.executable, 'build.py', 'emit'], cwd=doc, capture_output=True, text=True)
        man = json.load(open(os.path.join(doc, 'manifest.json')))
        row = [e for e in man['documents'] if e['url'] == URL][0]
        if row['status'] == 'ok' and row.get('last_verified') == '2026-12-21T10:00:00+00:00':
            print('ok    control: a whole file is still ok and still dated by the probe')
        else:
            print(f"FAIL: control row came out status {row['status']!r} date {row.get('last_verified')!r}")
            bad += 1
        print('documents-whole-test:', 'PASS' if bad == 0 else f'FAIL ({bad})')
        return 0 if bad == 0 else 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(run())
