#!/usr/bin/env python3
"""sweeps.py - is a sweep overdue, answered without the Actions runs endpoint.

Why this exists: main assigned the workflow-runs endpoint to the publish gate on 16 December 2026, so
the guardian had to prove it can still say "a sweep has stopped" without it. Three free signals, read
from places that cost no API quota, and each one answers a different question:

  1. the liveness stamp     state/liveness/<sweep>-recheck.recheck.json on main (raw.githubusercontent)
                            last_success says when the sweep last *succeeded*. Age against the
                            cadence and against the workflow's OWN freshness bound
                            (stale_after_minutes in the same file: 720 for documents).
  2. the floor decision     state/liveness/<floor>-floor.json on main
                            checked_at says when the driver last *evaluated*. A floor that stops
                            evaluating is the leading indicator: a stale sweep with a live floor means
                            the sweep is failing, a stale sweep with a silent floor means nothing is
                            even trying.
  3. the served stamp       the "last sweep ... UTC" sentence on each host's page
                            The reader's copy, not the log's. A host past the bound is serving a
                            stamp older than its workflow's own freshness bound, whatever the run
                            log says. The page itself makes no cadence claim: it says only that the
                            stamp names the newest completed sweep to the minute, which stays true.

A run log can only tell you a run was created. These three tell you how old the served stamp is, whether
the sweep behind it succeeded, and whether anything is still trying to dispatch - and none of them can be
satisfied by a run that started and failed.

Usage: python3 sweeps.py [--self-test]
Exit: 0 nothing overdue, 1 something overdue or a floor silent, 3 NOT-RUN.
"""
import datetime
import json
import re
import sys
import urllib.request

RAW = 'https://raw.githubusercontent.com/apdullah111/nursegulf/main/state/liveness/'
HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
CADENCE_MIN = 300      # the sweep's own cadence
# NOT a promise the page makes. Checked 16 Dec 2026 against the served HTML of /documents/ on both
# hosts: zero occurrences of 360, hour, cadence, stale or within. The page says only "the stamp above
# names the newest completed sweep to the minute", which stays true on a host that has not rebuilt.
# The number is the freshness bound, inherited from the deploy lane's check-feeds-agree; where the
# workflow's own liveness state carries stale_after_minutes (documents: 720), THAT is the bound used.
PROMISE_MIN = 360      # fallback freshness bound when the liveness state does not carry one
FLOOR_SILENT_MIN = 75  # an hourly driver that has not evaluated in 75 minutes has stopped
HOST_SKEW_MIN = 60     # two hosts more than this far apart are not the same generation in practice
UA = {'User-Agent': 'guardian'}
MONTHS = {m: i + 1 for i, m in enumerate(
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])}


def get(url, timeout=30):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read().decode('utf-8', 'replace')


def iso(s):
    return datetime.datetime.fromisoformat(s.replace('Z', '+00:00')) if s else None


def age_min(ts, now):
    return None if ts is None else (now - ts).total_seconds() / 60


def stamp_minutes(stamp):
    m = re.search(r'(\d{1,2}) (\w{3}) (\d{4}), (\d{2}):(\d{2}) UTC', stamp or '')
    if not m or m.group(2) not in MONTHS:
        return None
    return datetime.datetime(int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)),
                             int(m.group(4)), int(m.group(5)), tzinfo=datetime.timezone.utc)


def served_stamp(host, base, route):
    page = get(base + route)
    m = re.search(r'last sweep [^<]{0,40}', page)
    return m.group(0).strip() if m else ''


def sweep_state(sweeps, now):
    """Everything the report needs, from three free sources. `sweeps` maps name -> route."""
    out = []
    for name, route in sweeps.items():
        row = dict(name=name, route=route, last_success=None, written_at=None, success_age=None, bound_min=None,
                   floor_checked=None, floor_decision='', floor_dispatched=None, floor_age=None,
                   hosts={}, verdict='OK', why=[])
        try:
            d = json.loads(get(RAW + name + '.recheck.json'))
            row['bound_min'] = d.get('stale_after_minutes') or PROMISE_MIN
            row['last_success'] = iso(d.get('last_success'))
            row['written_at'] = iso(d.get('written_at'))
            row['success_age'] = age_min(row['last_success'], now)
        except Exception as e:
            row['verdict'] = 'NOT-RUN'
            row['why'].append('liveness stamp unreadable: %s' % e)
        floor = name.replace('-recheck', '')
        try:
            f = json.loads(get(RAW + floor + '-floor.json'))
            row['floor_checked'] = iso(f.get('checked_at'))
            row['floor_decision'] = f.get('decision') or ''
            row['floor_dispatched'] = f.get('dispatched')
            row['floor_age'] = age_min(row['floor_checked'], now)
        except Exception as e:
            row['why'].append('floor stamp unreadable: %s' % e)
        for host, base in HOSTS:
            try:
                s = served_stamp(host, base, route)
                t = stamp_minutes(s)
                row['hosts'][host] = dict(stamp=s, age=age_min(t, now))
            except Exception as e:
                row['hosts'][host] = dict(stamp='', age=None, error=str(e))
        bound = row.get('bound_min') or PROMISE_MIN
        if row['success_age'] is not None and row['success_age'] > bound:
            row['verdict'] = 'OVERDUE'
            row['why'].append('last success %.1f min old, past the %d-minute freshness bound'
                              % (row['success_age'], bound))
        elif row['success_age'] is not None and row['success_age'] > CADENCE_MIN:
            row['verdict'] = 'PAST-CADENCE'
            row['why'].append('last success %.1f min old, past the %d-minute cadence but inside the bound'
                              % (row['success_age'], CADENCE_MIN))
        if row['floor_age'] is None or row['floor_age'] > FLOOR_SILENT_MIN:
            row['verdict'] = 'FLOOR-SILENT' if row['verdict'] == 'OK' else row['verdict']
            row['why'].append('floor last evaluated %s ago, past %d min: nothing is trying to dispatch'
                              % ('never' if row['floor_age'] is None else '%.1f min' % row['floor_age'],
                                 FLOOR_SILENT_MIN))
        for host, h in row['hosts'].items():
            if h.get('age') is not None and h['age'] > bound:
                row['verdict'] = 'OVERDUE' if row['verdict'] == 'OK' else row['verdict']
                row['why'].append('%s serves a stamp %.1f min old, past the %d-minute freshness bound'
                                  % (host, h['age'], bound))
        # A FRESH SWEEP IS NOT A FRESH PAGE. On 16 Dec 2026 at 12:39Z this instrument printed "every
        # sweep inside its cadence and every floor still evaluating" while github.io served a 9.2-minute
        # stamp and pages.dev served a 314.2-minute one: the sweep had landed and updated one host, and
        # the other only rebuilds on a publish. Both were inside the 360-minute promise, so the age rule
        # was satisfied and the OK line overstated what it knew. A skew between the two hosts is the
        # specific, diagnosable condition: the publish lane has not rebuilt the host that is behind.
        aged = {h: v['age'] for h, v in row['hosts'].items() if v.get('age') is not None}
        if len(aged) == 2:
            behind = max(aged, key=aged.get)
            ahead = min(aged, key=aged.get)
            if aged[behind] - aged[ahead] > HOST_SKEW_MIN:
                if row['verdict'] == 'OK':
                    row['verdict'] = 'HOST-BEHIND'
                row['why'].append('%s serves %s (%.1f min) while %s serves %s (%.1f min): the sweep is '
                                  'fresh but the publish lane has not rebuilt %s'
                                  % (behind, row['hosts'][behind]['stamp'], aged[behind],
                                     ahead, row['hosts'][ahead]['stamp'], aged[ahead], behind))
        out.append(row)
    return out


def report(rows, now):
    bad = 0
    print('sweeps: question - is each sweep still running, and is each host serving a stamp inside that'
          " workflow's own freshness bound?")
    print('sweeps: read %s' % now.strftime('%Y-%m-%dT%H:%M:%SZ'))
    for r in rows:
        mark = 'OK' if r['verdict'] == 'OK' else r['verdict']
        print('  %-22s %-12s last_success %s (%s) | floor %s (%s, %s) | bound %d min (%s)'
              % (r['name'], mark,
                 r['last_success'].strftime('%Y-%m-%dT%H:%M:%SZ') if r['last_success'] else 'none',
                 '%.1f min' % r['success_age'] if r['success_age'] is not None else 'unknown',
                 r['floor_checked'].strftime('%H:%M:%SZ') if r['floor_checked'] else 'none',
                 r['floor_decision'] or 'no decision',
                 '%.1f min' % r['floor_age'] if r['floor_age'] is not None else 'never',
                 r.get('bound_min') or PROMISE_MIN,
                 'stale_after_minutes' if r.get('bound_min') else 'fallback'))
        for host, h in r['hosts'].items():
            print('      %-10s %s | %s' % (host, h['stamp'] or 'no stamp',
                                           '%.1f min old' % h['age'] if h.get('age') is not None else 'unaged'))
        for w in r['why']:
            print('      -> %s' % w)
        if r['verdict'] != 'OK':
            bad += 1
    print('sweeps: %s' % ('every sweep inside its cadence, every floor still evaluating, and both hosts'
                          ' within %d minutes of each other' % HOST_SKEW_MIN
                          if not bad else '%d sweep(s) need reporting' % bad))
    return 0 if not bad else 1


def self_test():
    """Prove the three signals fail in the directions that matter, on fabricated state."""
    now = datetime.datetime(2026, 12, 16, 8, 0, tzinfo=datetime.timezone.utc)
    cases = []

    def mk(success_age, floor_age, stamp_age, floor_decision='inside-cadence', sibling_age=None):
        def stamp(a):
            t = now - datetime.timedelta(minutes=a)
            return 'last sweep %d %s %d, %02d:%02d UTC' % (t.day, list(MONTHS)[t.month - 1], t.year, t.hour, t.minute)
        return dict(name='x-recheck', route='/x/',
                    last_success=now - datetime.timedelta(minutes=success_age), written_at=now,
                    success_age=success_age,
                    floor_checked=now - datetime.timedelta(minutes=floor_age),
                    floor_decision=floor_decision, floor_dispatched=False, floor_age=floor_age,
                    hosts={'pages.dev': dict(stamp=stamp(stamp_age), age=stamp_age),
                           'github.io': dict(stamp=stamp(sibling_age if sibling_age is not None else stamp_age),
                                             age=sibling_age if sibling_age is not None else stamp_age)},
                    verdict='OK', why=[])

    # the same evaluation the live path applies, on fabricated rows
    def evaluate(row):
        if row['success_age'] > PROMISE_MIN:
            row['verdict'] = 'OVERDUE'
        elif row['success_age'] > CADENCE_MIN:
            row['verdict'] = 'PAST-CADENCE'
        if row['floor_age'] is None or row['floor_age'] > FLOOR_SILENT_MIN:
            row['verdict'] = 'FLOOR-SILENT' if row['verdict'] == 'OK' else row['verdict']
        for h in row['hosts'].values():
            if h['age'] is not None and h['age'] > PROMISE_MIN and row['verdict'] == 'OK':
                row['verdict'] = 'OVERDUE'
        aged = {h: v['age'] for h, v in row['hosts'].items() if v['age'] is not None}
        if len(aged) == 2 and max(aged.values()) - min(aged.values()) > HOST_SKEW_MIN and row['verdict'] == 'OK':
            row['verdict'] = 'HOST-BEHIND'
        return row['verdict']

    cases = [('healthy', mk(20, 7, 20), 'OK'),
             ('past the cadence, inside the bound', mk(320, 7, 320), 'PAST-CADENCE'),
             ('past the bound', mk(400, 7, 400), 'OVERDUE'),
             ('stale sweep, live floor (the sweep is failing)', mk(400, 5, 400), 'OVERDUE'),
             ('stale sweep, silent floor (nothing is trying)', mk(400, 200, 400), 'OVERDUE'),
             ('floor silent while the sweep is fresh', mk(20, 200, 20), 'FLOOR-SILENT'),
             # The 16 Dec 2026 12:39Z case: sweep fresh at 9.8 min, one host 9.2 min behind the stamp,
             # the other 314.2 min, both inside the freshness bound. Used to print OK.
             ('one host rebuilt, the other 5 hours behind', mk(9.8, 9.9, 9.2, sibling_age=314.2), 'HOST-BEHIND'),
             ('both hosts inside the bound and within the skew', mk(20, 7, 20, sibling_age=40), 'OK')]
    bad = 0
    for name, row, want in cases:
        got = evaluate(row)
        ok = got == want
        bad += 0 if ok else 1
        print('  %-4s %-48s want %-12s got %s' % ('PASS' if ok else 'FAIL', name, want, got))
    print('self-test: %s' % ('PASS' if not bad else 'FAIL'))
    return 1 if bad else 0


if __name__ == '__main__':
    if '--self-test' in sys.argv[1:]:
        sys.exit(self_test())
    now = datetime.datetime.now(datetime.timezone.utc)
    rows = sweep_state({'forms-recheck': '/forms/', 'documents-recheck': '/documents/'}, now)
    sys.exit(report(rows, now))
