#!/usr/bin/env python3
"""The notice confirm sweep, shown as recorded state across sweeps rather than as harness output."""
import importlib.util, json, sys, os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('formsbuild', os.path.join(HERE, '..', 'forms', 'build.py'))
fb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fb)

N = {'id': 'prometric-nclex', 'title': 'NCLEX notice', 'url': 'https://example.test/notice'}
VTS, TS, DAY = '2026-12-15T12:00:00+00:00', '2026-12-15T12:00:00Z', '15 Dec 2026'
fails = []

def run(label, prev, r, expect):
    ev = fb.notice_transition(prev, r, VTS, TS, DAY, N)
    after = {k: prev.get(k) for k in ('text_sha', 'pending_sha256', 'pending_count', 'status')}
    print(label)
    print(f'   state {json.dumps(after, sort_keys=True)}  events={[e["event"] for e in ev]}')
    for k, v in expect.items():
        if after.get(k) != v:
            fails.append(f'{label}: {k} is {after.get(k)!r}, expected {v!r}')
    return ev

print('== the defect: a blocked body arriving between two good reads')
prev = {}
run('sweep 1  good read A', prev, {'status': 200, 'text_sha': 'A'}, {'text_sha': 'A', 'status': 'ok'})
run('sweep 2  BLOCKED body (challenge page, text_sha CH)', prev, {'status': 200, 'text_sha': 'CH'},
    {'text_sha': 'A', 'pending_sha256': 'CH', 'pending_count': 1, 'status': 'changed'})
run('sweep 3  good read A again', prev, {'status': 200, 'text_sha': 'A'}, {'text_sha': 'A', 'status': 'ok'})
if prev.get('pending_sha256') is not None:
    fails.append('a blocked body left a pending candidate behind after a good read')

print('\n== a genuine change, reported one sweep later')
prev = {}
run('sweep 1  good read A', prev, {'status': 200, 'text_sha': 'A'}, {'text_sha': 'A', 'status': 'ok'})
run('sweep 2  real change to B (first sight)', prev, {'status': 200, 'text_sha': 'B'},
    {'text_sha': 'A', 'pending_sha256': 'B', 'pending_count': 1, 'status': 'changed'})
ev = run('sweep 3  B seen again (confirmed)', prev, {'status': 200, 'text_sha': 'B'}, {'text_sha': 'B', 'status': 'ok'})
if [e['event'] for e in ev] != ['notice-changed']:
    fails.append('a confirmed change did not emit exactly one notice-changed event')
if ev and (ev[0]['before'], ev[0]['after']) != ('A', 'B'):
    fails.append('the event did not name before=A after=B')

print('\n== a blocked read never counts as agreement')
prev = {'text_sha': 'A', 'status': 'ok'}
run('BLOCKED status 403', prev, {'status': 403}, {'text_sha': 'A', 'status': 'blocked'})
run('good read A after the block', prev, {'status': 200, 'text_sha': 'A'}, {'text_sha': 'A', 'status': 'ok'})

print()
if fails:
    for f in fails:
        print('FAIL', f)
    sys.exit(1)
print('notice confirm sweep: every expected state matched, and the blocked body never became the baseline')
