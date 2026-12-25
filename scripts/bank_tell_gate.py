#!/usr/bin/env python3
"""Option-length tell gate: refuse a carried batch whose keys pile into one length rank.

WHY. On 17 December the served bank measured 60.10% of 2,669 MCQ items with the key strictly
second-longest, and 70.99% among the 77.6% of items whose four lengths are all different, against
25% chance. A candidate who always picks the second-longest option scores about 60%. The tell
predates the 14 December length passes (57.45% at d08ff79ca6, before a single option edit); those
passes moved keys off the longest position and made it 2.65 points worse, which is the whole lesson:
a rule that pushes mass out of one rank and into another does not fix a defect caused by mass
sitting in one rank.

The same rule is applied to the key's POSITION, for the same reason one layer over: on 24 December a
batch of six carried correct_index 0 six times because the writer typed the correct option first every
time. No bank-wide check could see it (six items cannot move a percentage) and the display permutation
hides it from a candidate, so it is refused at the batch, where a habit is still a habit.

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
  REPORT  everything else: a batch too small to satisfy the limit is reported and never refused;
          the spread between longest and shortest option is printed per item and flagged over 20
          characters, because forcing a writer to pad an option is not discipline.

THE FLOOR IS THREE, AND IT IS ARITHMETIC RATHER THAN TASTE. A 40% limit is satisfiable only when the
batch can be spread over enough ranks: two items can hold at most one rank each, so the worst rank is
always 50% and no arrangement passes. Three items can hold 1:1:1, which is 33%. Below three the rule
cannot be met by anything a writer does, so the gate reports instead of refusing; at three and above
it refuses. It was eight until 22 December, and that exemption is why a six-item batch passed this gate
with five keys at the shortest option while the publish gate - the same script, invoked by the publisher
over the delta since the last published commit - refused the same items as part of a twelve-item batch.
One property, one rule, wherever the rule can be applied.
  PRINT   the rank of every carried item, so a writer can see what to move.

The block below the verdict is a MEASUREMENT of the bank as it stands, printed so the gate doubles as
the retrofit's progress meter. It is labelled as a measurement and it never changes the exit code.

Exit 0 = the carried items do not repeat the shape, 1 = refused, 2 = NOT-RUN.
"""
import argparse
import collections
import json
import os
import shutil
import subprocess
import sys

SPREAD_FLAG = 20
MIN_BATCH = 3
MAX_RANK_SHARE = 0.40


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
    return dict(ci=ci, key=key, lengths=L, rank=1 + sum(1 for x in others if x < key),
                distinct=len(set(L)) == 4, spread=max(L) - min(L),
                strictly_second_longest=(sum(1 for x in others if x > key) == 1
                                         and sum(1 for x in others if x < key) == 2))


def bank_rank_shares(ref, repo, only_ids=None):
    """Rank shares over the whole bank at a ref, for the repair-batch exemption to trade against.

    ONLY_IDS restricts the count to items present at both refs. That matters: the first version read base
    n=2078 against head n=2081, because another lane had added three items between the two commits - so a
    0.28-point rise in rank 3 was three new items, not the repair, and the gate refused a repair that had not
    made anything worse. Comparing a repair means comparing the SAME items before and after.
    """
    items = items_at(ref, repo, None)
    if only_ids is not None:
        items = {k: v for k, v in items.items() if k in only_ids}
    shapes = [s for s in (shape(it) for it in items.values()) if s and s['distinct']]
    n = len(shapes) or 1
    c = collections.Counter(s['rank'] for s in shapes)
    return {r: c[r] / n for r in (1, 2, 3, 4)}, len(shapes)


def report_bank(ref, repo):
    rows = [s for s in (shape(i) for i in items_at(ref, repo).values()) if s]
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


def tell_fields_changed(before, after):
    """True when an item's answer can be read off the length of its options in a way it could not before.

    THE POPULATION OF THIS GATE IS ITEMS WHOSE OPTIONS OR KEY CHANGED, NOT EVERY ITEM WITH ANY FIELD TOUCHED.
    On 22 December a batch of six new items shared a publish with six items whose key_point had been repaired
    for an unrelated reason: a truncated sentence, cut at 80 characters, rewritten as a complete one. Their
    options and keys were untouched, so nothing about the tell had moved - but a diff over the whole item
    counted them, and twelve items were graded instead of six. That is the same defect as grading the whole
    bank: a statistic about option ordering has to be computed over the items whose option ordering changed.
    A key_point or explanation edit is invisible to a candidate choosing by length, and a scope that includes
    it makes the answer depend on what else was edited in the same window.
    """
    for field in ('options', 'correct_index', 'correct_indices'):
        if json.dumps(before.get(field), sort_keys=True) != json.dumps(after.get(field), sort_keys=True):
            return True
    return False


def fresh_ref(ref, repo):
    """Fetch `ref` and return its sha, or print NOT-RUN and return None."""
    node = shutil.which('node')
    if not node:
        print('NOT-RUN: node is not on PATH, so %s could not be fetched and nothing was compared' % ref)
        return None
    here = os.path.dirname(os.path.abspath(__file__))
    proc = subprocess.run([node, os.path.join(here, 'refs.mjs'), '--resolve', ref],
                          cwd=repo, capture_output=True, text=True)
    if proc.returncode != 0:
        print('NOT-RUN: %s' % (proc.stderr.strip() or 'could not fetch %s' % ref))
        return None
    return proc.stdout.strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--batch', help='a batch file the publish is about to carry')
    ap.add_argument('--changed-from', help='base ref: items added or changed between it and --head are checked')
    ap.add_argument('--head', default='origin/source')
    ap.add_argument('--bank-ref', default='origin/source')
    ap.add_argument('--repo', default='/tmp/guardian')
    ap.add_argument('--quiet-measurement', action='store_true')
    args = ap.parse_args()

    # A REF IS TRUSTED ONLY WHEN THIS RUN FETCHED IT (scripts/refs.mjs, 25 December 2026). Resolving
    # origin/source with rev-parse answers "does it resolve", not "is it current": on 25 December a
    # stale ref made another check refuse a publish over a file the branch held. The same fetch is
    # used here, and a failed fetch is NOT-RUN rather than a comparison against whatever was on disk.
    for name in ('head', 'bank_ref'):
        resolved = fresh_ref(getattr(args, name), args.repo)
        if resolved is None:
            return 2
        setattr(args, name, resolved)

    carried, source = [], ''
    # Defined here, not only in the --changed-from branch: a --batch run that reaches the rank limit used to
    # die with UnboundLocalError, which is a gate that cannot answer. It only surfaced on 22 December, when the
    # floor came down to three and a six-item batch finally reached the branch.
    is_repair = False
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
            if iid not in old or tell_fields_changed(old[iid], it):
                carried.append(it)
        source = 'items added or changed between %s and %s' % (args.changed_from, args.head)
        # A REPAIR BATCH IS EXEMPT FROM THE BATCH RANK LIMIT, AND ONLY A REPAIR BATCH.
        # The limit exists to stop a batch teaching a positional tell. A repair batch takes items that were
        # teaching one and moves them toward the band, and it is BY CONSTRUCTION concentrated at the rank it
        # repairs: on 18 December a 54-item distractor repair put 19 of 41 four-distinct-length items at rank 4,
        # five and a half deviations above the bank's 14.75%. That is a selection effect, not a defect - the
        # batch was chosen as the top of the ratio distribution, which is the same fact as "the key is the
        # longest option".
        # So the exemption is a SCOPE change, not a threshold change: a repair batch is graded on the number a
        # student actually meets - the bank-wide rank distribution, before against after - and it must be no
        # worse. A "repair" that moved an answer, or that added an item, is not a repair and gets the old rule.
        answer_moved = [it.get('id') for it in carried
                        if it.get('id') in old and old[it['id']].get('correct_index') != it.get('correct_index')]
        added_items = [it.get('id') for it in carried if it.get('id') not in old]
        is_repair = bool(carried) and not answer_moved and not added_items
    else:
        print('NOT-RUN: give --batch or --changed-from')
        return 2

    print('option-length tell gate')
    print('  SCOPE: %s - %d item(s) this publish is about to carry.' % (source, len(carried)))
    print('  This gate never checks the bank. Green means this batch does not repeat the shape, NOT'
          '\n  that the bank is clean; red means this batch is refused, NOT that the site is broken.')

    shapes, skipped, tied, all_mcq = [], 0, [], []
    for it in carried:
        s = shape(it)
        if not s:
            skipped += 1
            continue
        s['id'] = it.get('id')
        all_mcq.append(s)
        if s['distinct']:
            shapes.append(s)
        else:
            tied.append(s)

    for s in shapes + tied:
        print('  item %-14s rank %d  lengths %s  key %d%s'
              % (s['id'], s['rank'], s['lengths'], s['key'], '' if s['distinct'] else '  (tied lengths, not counted)'))
        if s['spread'] > SPREAD_FLAG:
            print('       FLAG spread %d characters between longest and shortest option (reported, not refused)'
                  % s['spread'])

    print('  checked %d four-option MCQ with distinct lengths, %d with tied lengths (reported, not counted), '
          '%d item(s) not a four-option MCQ' % (len(shapes), len(tied), skipped))

    refused = False
    if len(shapes) >= MIN_BATCH:
        ranks = collections.Counter(s['rank'] for s in shapes)
        top_rank, top_n = ranks.most_common(1)[0]
        share = top_n / len(shapes)
        print('  balance: %s | worst rank %d holds %d of %d (%.1f%%, limit %.0f%%)'
              % (' '.join('%d:%d' % (r, ranks[r]) for r in (1, 2, 3, 4)), top_rank, top_n,
                 len(shapes), 100 * share, 100 * MAX_RANK_SHARE))
        if share > MAX_RANK_SHARE and is_repair:
            base_items = items_at(args.changed_from, args.repo, None)
            head_items = items_at(args.head, args.repo, None)
            both = set(base_items) & set(head_items)
            base_shares, base_n = bank_rank_shares(args.changed_from, args.repo, both)
            head_shares, head_n = bank_rank_shares(args.head, args.repo, both)
            worse = [r for r in (3, 4) if head_shares[r] > base_shares[r] + 1e-9]
            print('  REPAIR BATCH: no item added, no correct_index moved (%d item(s) carried), so the batch'
                  % len(carried))
            print('  rank limit does not apply. It is graded on the bank a student meets instead:')
            print('    bank rank share, distinct-length items   base n=%d   head n=%d' % (base_n, head_n))
            for r in (1, 2, 3, 4):
                print('      rank %d  %.2f%% -> %.2f%%%s' % (r, 100 * base_shares[r], 100 * head_shares[r],
                      '   WORSE' if r in worse else ''))
            if worse:
                refused = True
                print('  REFUSE: the repair made the served bank worse at rank %s - the exemption is traded'
                      % ', '.join(str(r) for r in worse))
                print('          against this number, and the number moved the wrong way')
            else:
                print('  EXEMPT: a repair batch, and the bank-wide rank distribution is no worse')
        elif share > MAX_RANK_SHARE:
            refused = True
            print('  REFUSE: rank %d holds %.1f%% of a batch of %d, over the %.0f%% limit'
                  % (top_rank, 100 * share, len(shapes), 100 * MAX_RANK_SHARE))
    else:
        ranks = collections.Counter(s['rank'] for s in shapes)
        print('  balance: %s | %d item(s), under the %d-item floor, so reported and not refused'
              % (' '.join('%d:%d' % (r, ranks[r]) for r in (1, 2, 3, 4)), len(shapes), MIN_BATCH))

    # THE SAME RULE ON THE KEY'S POSITION, because the same habit makes the same shape and the rank
    # rule cannot see it. On 24 December six items in one batch all carried correct_index 0: the writer
    # typed the correct option first every time, six times running. Nothing in the bank showed it -
    # over 1,502 gulf MCQs index 0 sits at 27.9% against a 25% chance rate and check-option-positions
    # allows 30% for a four-option format - because six items cannot move a bank-wide percentage. A
    # batch can be asked the per-batch question the rank rule already asks of length: no single index
    # above 40% of it. The display permutation hides the source index from a candidate, which is why
    # this is not a tell a reader can use; it is a habit, and a habit is what a gate is for.
    if len(all_mcq) >= MIN_BATCH:
        idx = collections.Counter(s['ci'] for s in all_mcq)
        top_i, top_ic = idx.most_common(1)[0]
        ishare = top_ic / len(all_mcq)
        print('  key position: %s | worst index %d holds %d of %d (%.1f%%, limit %.0f%%)'
              % (' '.join('%d:%d' % (i, idx[i]) for i in sorted(idx)), top_i, top_ic, len(all_mcq),
                 100 * ishare, 100 * MAX_RANK_SHARE))
        if ishare > MAX_RANK_SHARE and not is_repair:
            refused = True
            print('  REFUSE: correct_index %d holds %.1f%% of a batch of %d, over the %.0f%% limit'
                  % (top_i, 100 * ishare, len(all_mcq), 100 * MAX_RANK_SHARE))
            print('          a writer typing the key first every time is a habit to break at the batch,')
            print('          not a tell to argue about, because a permutation that is ever wrong exposes it')

    if not args.quiet_measurement:
        report_bank(args.bank_ref, args.repo)

    if refused:
        print('  VERDICT: REFUSED - this batch repeats the shape the gate exists to stop')
        return 1
    print('  VERDICT: PASS for this batch')
    return 0


if __name__ == '__main__':
    sys.exit(main())
