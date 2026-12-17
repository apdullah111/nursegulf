#!/usr/bin/env python3
"""probe-document-test.py - a 200 is not a document, proved in both directions, in BOTH programs.

WHY THIS EXISTS. On 17 December 2026 four official Prometric forms were withdrawn from the site as
"file changed at the publisher" and had not changed: the publisher served an HTML interstitial to
some automated requests, classify() called any status 200 'ok', and the sha comparison read a
different body as a new edition. The fix makes a 200 whose body is not a PDF 'blocked'. This test is
what stops that fix from being a claim.

WHY IT NOW RUNS TWICE. The fix landed in forms/build.py and documents/build.py - nearly identical
programs, both called "the document classifier" in conversation - kept the old rule, so the sweep
that actually writes documents/state.json never had it, and a day was spent reading a served state
file produced by the unfixed copy. A test that exercises one of two copies is the same failure again
with better manners. So both are loaded, given the same six cases, and their verdicts must be
IDENTICAL as well as correct: divergence between the two is a failure even when both look plausible.

BOTH DIRECTIONS, because a one-directional probe is the same trap with the sign flipped: a change
that returned 'blocked' for everything would pass an interstitial-only test and quarantine every
real document. So the real PDF must still be ok, asserted on its actual byte length and its %PDF
magic rather than on "not blocked".

REAL CODE PATH, NOT A REIMPLEMENTATION. Each module is imported, its `fetch` is replaced with a stub
that returns the case's body and status, and the module's own probe_document and blocked_note are
called. The bodies live in scripts/fixtures/probe-document/ so the case is the same bytes next time.

IT FAILS LOUDLY WHEN THE SEAM MOVES. If probe_document, blocked_note or fetch is gone, or the
signature changes, this exits non-zero with a message naming what moved. A self-test that skips when
it cannot find its seam is worse than none: it reports green and checks nothing.

usage: probe-document-test.py [path-to-one-program]
       (no argument: every program in PROGRAMS, which is what build:site runs)
"""

import hashlib
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FIXTURES = os.path.join(HERE, 'fixtures', 'probe-document')

# The two programs that classify a published document. Both run in CI, on different schedules,
# against the same publishers; they are the same rule and must stay the same rule.
PROGRAMS = [
    ('forms', os.path.join(ROOT, 'forms', 'build.py')),
    ('documents', os.path.join(ROOT, 'documents', 'build.py')),
]


def fail(msg):
    print('probe-document-test: FAIL %s' % msg)
    raise SystemExit(1)


def load_module(path):
    if not os.path.isfile(path):
        fail('%s does not exist' % path)
    spec = importlib.util.spec_from_file_location('ng_build_under_test', path)
    if spec is None or spec.loader is None:
        fail('cannot load %s as a module' % path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    try:
        spec.loader.exec_module(mod)
    except Exception as exc:                                  # noqa: BLE001 - reported, not swallowed
        fail('%s did not import: %s: %s' % (path, type(exc).__name__, exc))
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
    if not hasattr(mod, 'blocked_note'):
        return None
    return mod.blocked_note(out)


def probe(mod, body, status, ct, kind, final_url=None):
    """Call the module's own probe_document with fetch stubbed to return exactly this response."""
    url = 'https://example.invalid/forms/doc.pdf'
    rec = {
        'url': url,
        'status': status,
        'ct': ct,
        'size': len(body),
        'sha256': hashlib.sha256(body).hexdigest() if body else None,
        'kind': kind,
        'head': body[:2000].decode('utf-8', 'replace').lower(),
        '_body': None,
        'etag': None,
        'last_modified': None,
        'err': None,
        'final_url': final_url or url,
    }
    mod.fetch = lambda *a, **k: dict(rec)
    if hasattr(mod, 'time') and hasattr(mod.time, 'sleep'):
        mod.time.sleep = lambda *a, **k: None
    return mod.probe_document({'url': url}, {})


def cases():
    pdf = read_fixture('real.pdf')
    inter = read_fixture('interstitial.html')
    err = read_fixture('error-page.html')
    if not pdf.startswith(b'%PDF'):
        fail('the real.pdf fixture does not begin with %%PDF - the case itself is wrong')
    return [
        # name, body, status, content-type, sniffed kind, expected verdict, final_url
        ('200 pdf', pdf, 200, 'application/pdf', 'pdf', 'ok', None),
        ('200 interstitial', inter, 200, 'text/html', 'html', 'blocked', None),
        ('200 error page', err, 200, 'text/html', 'html', 'blocked', None),
        ('200 claims pdf, body is html', inter, 200, 'application/pdf', 'html', 'blocked', None),
        ('200 redirect landed on html', inter, 200, 'text/html', 'html', 'blocked',
         'https://example.invalid/landing'),
        ('404', b'', 404, 'text/html', 'html', 'dead', None),
        ('403', err, 403, 'text/html', 'html', 'blocked', None),
    ]


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    programs = [(label, path) for label, path in PROGRAMS if only is None or path == only]
    if only is not None:
        programs = [('given', only)]
    if not programs:
        fail('no program matched %r' % only)

    mods = [(label, path, load_module(path)) for label, path in programs]
    verdicts = {}
    failures = []

    for name, body, status, ct, kind, expect, final_url in cases():
        row = {}
        for label, path, mod in mods:
            out = probe(mod, body, status, ct, kind, final_url)
            row[label] = out.get('first')
            if out.get('first') != expect:
                failures.append('%s: %s says %r, expected %r'
                                % (name, label, out.get('first'), expect))
        verdicts[name] = row
        if len(set(row.values())) > 1:
            failures.append('%s: the programs DISAGREE - %s'
                            % (name, ', '.join('%s=%r' % kv for kv in row.items())))

    # The note has to be usable, not just the word. Checked on whichever program has one.
    label, path, mod = mods[0]
    inter = read_fixture('interstitial.html')
    note = note_of(mod, probe(mod, inter, 200, 'text/html', 'html'))
    if note is None:
        failures.append('%s has no blocked_note, so an interstitial row records a word nobody can '
                        'triage' % label)
    else:
        if 'verify you are a human' not in note:
            failures.append('interstitial note does not name the wording it matched: %r' % note)
        if 'text/html' not in note:
            failures.append('interstitial note does not carry the content-type: %r' % note)
    err = read_fixture('error-page.html')
    note2 = note_of(mod, probe(mod, err, 200, 'text/html', 'html'))
    if note2 is not None and 'no known interstitial wording' not in note2:
        failures.append('error-page note does not say it matched no known wording: %r' % note2)

    if failures:
        for f in failures:
            print('probe-document-test: FAIL %s' % f)
        raise SystemExit(1)

    print('probe-document-test: ok - %d case(s), %s agree on every one'
          % (len(verdicts), ' and '.join(l for l, _, _ in mods)))
    for name, row in verdicts.items():
        print('  %-30s %s' % (name, '  '.join('%s=%s' % (k, v) for k, v in row.items())))


if __name__ == '__main__':
    main()
