#!/usr/bin/env python3
"""probe-document-test.py - a 200 is not a document, proved in both directions.

WHY THIS EXISTS. On 17 December 2026 four official Prometric forms were withdrawn from the site as
"file changed at the publisher" and had not changed: the publisher served an HTML interstitial to
some automated requests, classify() called any status 200 'ok', and the sha comparison read a
different body as a new edition. The fix makes a 200 whose body is not a PDF 'blocked'. This test is
what stops that fix from being a claim.

BOTH DIRECTIONS, because a one-directional probe is the same trap with the sign flipped: a change
that returned 'blocked' for everything would pass an interstitial-only test and quarantine every
real document. So the real PDF must still be ok, asserted on its actual byte length and its %PDF
magic rather than on "not blocked".

REAL CODE PATH, NOT A REIMPLEMENTATION. forms/build.py is imported, its `fetch` is replaced with a
stub that returns one of the three committed bodies, and the module's own probe_document and
blocked_note are called. The bodies live in scripts/fixtures/probe-document/ so the case is the same
bytes next time.

IT FAILS LOUDLY WHEN THE SEAM MOVES. If probe_document, blocked_note or fetch is gone, or the
signature changes, this exits non-zero with a message naming what moved. A self-test that skips when
it cannot find its seam is worse than none: it reports green and checks nothing.

usage: probe-document-test.py [path-to-forms/build.py]
"""

import hashlib
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FIXTURES = os.path.join(HERE, 'fixtures', 'probe-document')
BUILD = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'forms', 'build.py')


def fail(msg):
    print('probe-document-test: FAIL %s' % msg)
    raise SystemExit(1)


def load_module(path):
    if not os.path.isfile(path):
        fail('%s does not exist' % path)
    spec = importlib.util.spec_from_file_location('ng_forms_build_under_test', path)
    if spec is None or spec.loader is None:
        fail('cannot load %s as a module' % path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    try:
        spec.loader.exec_module(mod)
    except Exception as exc:                                  # noqa: BLE001 - reported, not swallowed
        fail('%s did not import: %s: %s' % (path, type(exc).__name__, exc))
    # probe_document and fetch are the seam this test stubs: without them there is nothing to test,
    # so their absence is a hard failure here. blocked_note is checked after the behavioural cases
    # have run, so that a module without it still reports WHAT IT DID WRONG rather than only that a
    # name is missing - the red has to name the defect, not the refactor.
    for name in ('probe_document', 'fetch'):
        if not hasattr(mod, name):
            fail('%s has no %s - the seam this test stubs has moved, and a test that skips is '
                 'worse than none' % (path, name))
    return mod


def read_fixture(name):
    path = os.path.join(FIXTURES, name)
    if not os.path.isfile(path):
        fail('fixture %s is missing from %s' % (name, FIXTURES))
    with open(path, 'rb') as fh:
        return fh.read()


def note_of(mod, out):
    """The module's own blocked_note, or None when it has none - a failure the caller records."""
    if not hasattr(mod, 'blocked_note'):
        return None
    return mod.blocked_note(out)


def probe(mod, body, ct, kind):
    """Call the module's own probe_document with fetch stubbed to return exactly this body."""
    rec = {
        'url': 'https://example.invalid/forms/doc.pdf',
        'status': 200,
        'ct': ct,
        'size': len(body),
        'sha256': hashlib.sha256(body).hexdigest(),
        'kind': kind,
        'head': body[:2000].decode('utf-8', 'replace').lower(),
        '_body': None,
        'etag': None,
        'last_modified': None,
        'err': None,
        'final_url': 'https://example.invalid/forms/doc.pdf',
    }
    mod.fetch = lambda *a, **k: dict(rec)
    if hasattr(mod, 'time') and hasattr(mod.time, 'sleep'):
        mod.time.sleep = lambda *a, **k: None
    return mod.probe_document({'url': rec['url']}, {})


def main():
    mod = load_module(BUILD)
    failures = []

    # 1. A real PDF is still ok, and it is the same bytes.
    pdf = read_fixture('real.pdf')
    if not pdf.startswith(b'%PDF'):
        fail('the real.pdf fixture does not begin with %%PDF - the case itself is wrong')
    out = probe(mod, pdf, 'application/pdf', 'pdf')
    if out.get('first') != 'ok':
        failures.append('real.pdf: first=%r, expected ok (a real document must not be blocked)'
                        % out.get('first'))
    if out.get('kind') != 'pdf' or out.get('size') != len(pdf):
        failures.append('real.pdf: kind=%r size=%r, expected pdf and %d bytes'
                        % (out.get('kind'), out.get('size'), len(pdf)))

    # 2. An interstitial served as 200 is blocked, and the note says which wording matched.
    inter = read_fixture('interstitial.html')
    out = probe(mod, inter, 'text/html', 'html')
    if out.get('first') != 'blocked':
        failures.append('interstitial: first=%r, expected blocked (this is the 17 Dec defect)'
                        % out.get('first'))
    note = note_of(mod, out)
    if note is None:
        failures.append('the module has no blocked_note, so an interstitial row records a word '
                        'nobody can triage')
    elif 'verify you are a human' not in note:
        failures.append('interstitial note does not name the wording it matched: %r' % note)
    if note is not None and 'text/html' not in note:
        failures.append('interstitial note does not carry the content-type: %r' % note)

    # 3. A 200 HTML page with no interstitial wording is blocked too, and the note SAYS it found no
    #    known wording rather than implying one. 'blocked' is the safe side because it keeps the
    #    row's copy and leaves a note; 'ok' would put an error page where a form should be and
    #    nobody would find out until a reader complained.
    err = read_fixture('error-page.html')
    out = probe(mod, err, 'text/html', 'html')
    if out.get('first') != 'blocked':
        failures.append('error page: first=%r, expected blocked' % out.get('first'))
    note = note_of(mod, out)
    if note is None:
        pass  # already recorded above
    elif 'no known interstitial wording' not in note:
        failures.append('error-page note does not say it matched no known wording: %r' % note)
    if note is not None and '503' not in note:
        failures.append('error-page note does not show the first bytes: %r' % note)

    if failures:
        for f in failures:
            print('probe-document-test: FAIL %s' % f)
        raise SystemExit(1)
    print('probe-document-test: ok - real PDF ok (%d bytes), interstitial blocked (%r), '
          'error page blocked (%r)' % (len(pdf), note_of(mod, probe(mod, inter, 'text/html', 'html')),
                                       note_of(mod, probe(mod, err, 'text/html', 'html'))))


if __name__ == '__main__':
    main()
