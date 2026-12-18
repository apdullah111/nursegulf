#!/usr/bin/env python3
"""Option-length tell gate: refuse a carried batch whose keys pile into one length rank.

WHY. On 17 December the served bank measured 60.10% of 2,669 MCQ items with the key strictly
second-longest, and 70.99% among the 77.6% of items whose four lengths are all different, against
25% chance. A candidate who always picks the second-longest option scores about 60%. The tell
predates the 14 December length passes (57.45% at d08ff79ca6, before a single option edit); those
passes moved keys off the longest position and made it 2.65 points worse, which is the whole lesson:
a rule that pushes mass out of one rank and into another does not fix a defect caused by mass
sitting in one rank.

So this gate does not refuse a rank. It refuses a batch that repeats the shape - any single rank
holding more than 40% of a batch of eight or more four-option MCQ items. An eight-item batch has to
put roughly two keys at each rank, and it does not matter which two go where.

SCOPE, AND THIS IS THE POINT OF THE INSTRUMENT. It checks only the items the publish in front of it
is about to carry: items added or changed by the batch being shipped. IT NEVER CHECKS THE BANK. A
margin rule pointed at the bank would refuse 1,086 of the existing 1,604 affected items, the first
publish after it landed would block, and the check would be weakened to get a build out. That is how
a gate dies. Green here means "this batch does not repeat the shape", not "the bank is clean".

CONDITIONS.
  REFUSE  the batch carries 8 or more four-option MCQ items whose four lengths are all different,
          and any single rank holds more than 40% of them. Tied items are counted separately and
          never contribute to the balance.
  REPORT  everything else: a batch under 8 items is reported and never refused, because a single
          correction should not be blocked and the bank measurement below catches drift; the spread
          between longest and shortest option is printed per item and flagged over 20 characters,
          because forcing a writer to pad an option is not discipline.
  PRINT   the rank of every carried item, so a writer can see what to move.

The block below the verdict is a MEASUREMENT of the bank as it stands, printed so the gate doubles as
the retrofit's progress meter. It is labelled as a measurement and it never changes the exit code.

Exit 0 = the carried items do not repeat the shape, 1 = refused, 2 = NOT-RUN.
"""
import argparse
import collections
import json
import os
import re
import statistics
import subprocess
import sys

SPREAD_FLAG = 20
MIN_BATCH = 8
MAX_RANK_SHARE = 0.40

# THE RATIO BAND (main, 18 Dec 2026 10:06 Cairo): the key's length against the mean of its
# distractors, per item, whatever rank the key sits in. 1.00 +/- 0.15 is chosen for the reason the
# tell exists, not for the number it produces: inside 0.15 the key's length carries no information
# about which option it is, so ranking by length cannot beat guessing; outside it the rank is
# predictable in some direction and the tell is exploitable. The bank measured 1.08-1.13 in all
# thirteen sections on 18 Dec, which is why 1,121 of 2,670 items fail this band. A band widened
# until the bank passes would be a description of the bank, not a standard. Do not widen it.
RATIO_TARGET = 1.00
RATIO_BAND = 0.15


def git(*args, cwd):
    r = subprocess.run(['git'] + list(args), cwd=cwd, capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None


def items_in_batch(path):
    with open(path, encoding='utf-8') as f:
        d = json.load(f)
    return d.get('items') or []


def items_at(ref, repo, paths=None):
    if paths is None:
        out = git('ls-tree', '-r', '--name-only', ref, 'bank-input/', cwd=repo) or ''
        paths = [p for p in out.splitlines() if p.endswith('.json')]
    items = {}
    for p in paths:
        raw = git('show', '%s:%s' % (ref, p), cwd=repo)
        if not raw:
            continue
        try:
            d = json.loads(raw)
        except ValueError:
            continue
        for it in (d.get('items') or []):
            if it.get('id') and it['id'] not in items:
                items[it['id']] = it
    return items


def shape(item):
    """Return a dict of lengths/ranks for a four-option MCQ, else None."""
    if item.get('item_type') != 'mcq':
        return None
    opts = item.get('options') or []
    ci = item.get('correct_index')
    if len(opts) != 4 or not isinstance(ci, int) or not (0 <= ci < 4):
        return None
    L = [len(o) for o in opts]
    key = L[ci]
    others = [L[k] for k in range(4) if k != ci]
    mean_others = sum(others) / 3.0
    # NUMERIC OPTIONS ARE OUT OF SCOPE: a calculation item answers with "2.4" and "1.5", so a
    # character ratio measures digits, not prose (nclex-0264 reads 0.43 because "3" is shorter than
    # "2.4"). Counted and named separately in every report so the totals reconcile.
    numeric = sum(1 for o in opts if re.match(r'^[\d.,/:\s-]+$', o.strip())) >= 3
    return dict(ci=ci, key=key, lengths=L, rank=1 + sum(1 for x in others if x < key),
                distinct=len(set(L)) == 4, spread=max(L) - min(L),
                ratio=(key / mean_others if mean_others else 0.0), numeric=numeric,
                strictly_second_longest=(sum(1 for x in others if x > key) == 1
                                         and sum(1 for x in others if x < key) == 2))


def report_bank(ref, repo):
    rows = []
    for iid, it in items_at(ref, repo).items():
        s = shape(it)
        if s:
            s['id'] = iid
            rows.append(s)
    n = len(rows)
    if not n:
        print('  MEASUREMENT: bank unreadable at %s' % ref)
        return
    ranks = collections.Counter(r['rank'] for r in rows)
    distinct = [r for r in rows if r['distinct']]
    dranks = collections.Counter(r['rank'] for r in distinct)
    s2 = sum(1 for r in distinct if r['strictly_second_longest'])
    print('  MEASUREMENT, not a condition, and it does not affect the exit code:')
    print('    bank at %s: %d four-option MCQ' % (ref, n))
    print('    rank of the key among the four lengths (1=shortest), all items: '
          + ' | '.join('%d %d (%.2f%%)' % (r, ranks[r], 100 * ranks[r] / n) for r in (1, 2, 3, 4)))
    print('    the same over the %d items with four distinct lengths: %s'
          % (len(distinct), ' | '.join('%d %d (%.2f%%)' % (r, dranks[r], 100 * dranks[r] / len(distinct))
                                       for r in (1, 2, 3, 4))))
    print('    strictly second-longest among the distinct-length items: %d (%.2f%%)'
          % (s2, 100 * s2 / len(distinct) if distinct else 0))
    prose = [r for r in rows if not r.get('numeric')]
    numeric = [r for r in rows if r.get('numeric')]
    lo, hi = RATIO_TARGET - RATIO_BAND, RATIO_TARGET + RATIO_BAND
    inside = [r for r in prose if lo <= r['ratio'] <= hi]
    print('    RATIO BAND %.2f to %.2f, the acceptance test: %d of %d prose items inside (%.1f%%), '
          '%d failing; median ratio %.2f'
          % (lo, hi, len(inside), len(prose), 100 * len(inside) / len(prose) if prose else 0,
             len(prose) - len(inside), statistics.median([r['ratio'] for r in prose]) if prose else 0))
    print('    numeric items out of scope (a character ratio measures digits): %d%s'
          % (len(numeric), '' if not numeric else ' - ' + ', '.join(r['id'] for r in numeric[:8])))
    # THE NUMBER A STUDENT EXPLOITS, and the one to quote: pick one rank and score it.
    best_rank, best_n = ranks.most_common(1)[0]
    print('    EXPLOITABLE: always picking the rank-%d option (1=shortest) scores %.2f%% of the bank '
          'against 25%% chance; the repair is done when every rank sits near 25%%.'
          % (best_rank, 100 * best_n / n))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--batch', help='a batch file the publish is about to carry')
    ap.add_argument('--changed-from', help='base ref: items added or changed between it and --head are checked')
    ap.add_argument('--head', default='origin/source')
    ap.add_argument('--bank-ref', default='origin/source')
    ap.add_argument('--repo', default='/tmp/guardian')
    ap.add_argument('--quiet-measurement', action='store_true')
    args = ap.parse_args()

    carried, source = [], ''
    if args.batch:
        carried = items_in_batch(args.batch)
        source = 'batch file %s' % os.path.basename(args.batch)
    elif args.changed_from:
        changed = git('diff', '--name-only', args.changed_from, args.head, '--', 'bank-input/',
                      cwd=args.repo)
        if changed is None:
            print('NOT-RUN: cannot diff %s..%s' % (args.changed_from, args.head))
            return 2
        paths = [p for p in changed.splitlines() if p.endswith('.json')]
        new, old = items_at(args.head, args.repo, paths), items_at(args.changed_from, args.repo, paths)
        for iid, it in new.items():
            if iid not in old or json.dumps(old[iid], sort_keys=True) != json.dumps(it, sort_keys=True):
                carried.append(it)
        source = 'items added or changed between %s and %s' % (args.changed_from, args.head)
    else:
        print('NOT-RUN: give --batch or --changed-from')
        return 2

    print('option-length tell gate')
    print('  SCOPE: %s - %d item(s) this publish is about to carry.' % (source, len(carried)))
    print('  This gate never checks the bank. Green means this batch does not repeat the shape, NOT'
          '\n  that the bank is clean; red means this batch is refused, NOT that the site is broken.')

    shapes, skipped, tied, numeric = [], 0, [], []
    for it in carried:
        s = shape(it)
        if not s:
            skipped += 1
            continue
        s['id'] = it.get('id')
        if s.get('numeric'):
            numeric.append(s)
        elif s['distinct']:
            shapes.append(s)
        else:
            tied.append(s)

    for s in shapes + tied + numeric:
        print('  item %-14s rank %d  lengths %s  key %d  ratio %.2f%s'
              % (s['id'], s['rank'], s['lengths'], s['key'], s['ratio'],
                 '  NUMERIC, ratio out of scope' if s.get('numeric')
                 else ('' if s['distinct'] else '  (tied lengths, not counted)')))
        if s['spread'] > SPREAD_FLAG:
            print('       FLAG spread %d characters between longest and shortest option (reported, not refused)'
                  % s['spread'])

    print('  checked %d four-option MCQ with distinct lengths, %d with tied lengths (reported, not counted), '
          '%d numeric (ratio out of scope, named above), %d item(s) not a four-option MCQ'
          % (len(shapes), len(tied), len(numeric), skipped))

    refused = False
    if len(shapes) >= MIN_BATCH:
        ranks = collections.Counter(s['rank'] for s in shapes)
        top_rank, top_n = ranks.most_common(1)[0]
        share = top_n / len(shapes)
        print('  balance: %s | worst rank %d holds %d of %d (%.1f%%, limit %.0f%%)'
              % (' '.join('%d:%d' % (r, ranks[r]) for r in (1, 2, 3, 4)), top_rank, top_n,
                 len(shapes), 100 * share, 100 * MAX_RANK_SHARE))
        if share > MAX_RANK_SHARE:
            refused = True
            print('  REFUSE: rank %d holds %.1f%% of a batch of %d, over the %.0f%% limit'
                  % (top_rank, 100 * share, len(shapes), 100 * MAX_RANK_SHARE))
    else:
        ranks = collections.Counter(s['rank'] for s in shapes)
        print('  balance: %s | %d item(s), under the %d-item floor, so reported and not refused'
              % (' '.join('%d:%d' % (r, ranks[r]) for r in (1, 2, 3, 4)), len(shapes), MIN_BATCH))

    lo, hi = RATIO_TARGET - RATIO_BAND, RATIO_TARGET + RATIO_BAND
    outside = [s for s in shapes + tied if not (lo <= s['ratio'] <= hi)]
    if outside:
        refused = True
        print('  REFUSE: %d carried item(s) sit outside the ratio band %.2f to %.2f, whatever rank the key holds:'
              % (len(outside), lo, hi))
        for s in sorted(outside, key=lambda x: -abs(x['ratio'] - RATIO_TARGET)):
            print('    %-14s ratio %.2f  lengths %s  key %d' % (s['id'], s['ratio'], s['lengths'], s['key']))
    else:
        print('  ratio band %.2f to %.2f: every carried prose item inside it' % (lo, hi))

    if not args.quiet_measurement:
        report_bank(args.bank_ref, args.repo)

    if refused:
        print('  VERDICT: REFUSED - this batch repeats the shape the gate exists to stop')
        return 1
    print('  VERDICT: PASS for this batch')
    return 0


if __name__ == '__main__':
    sys.exit(main())
