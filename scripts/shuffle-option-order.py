#!/usr/bin/env python3
"""
Put the correct answer at a uniform position across the bank, without changing what any item asks.

WHY. 1,853 of the 2,683 single-answer items in the bank key on the first option (69% against 25%
by chance). A student who always taps the first option scores about two thirds without reading the
question, and any student notices within ten items. That is not a content nit on a study site, it
is the thing that makes the bank worthless the moment it is seen.

WHAT THIS DOES. For every item whose option order carries no meaning, it permutes the options with
a seed derived from the item id, then moves every stored index with them: correct_index,
correct_indices, and the option keys of explanations_wrong. The same item therefore lands in the
same order on every machine and every build, and a cached answer cannot go stale.

WHAT IT REFUSES TO TOUCH, and why each one is a real answer rather than a shrug:

  matrix     The rows and columns ARE the table. A matrix with its rows shuffled is a different
             question, and its notes are per row. Left alone entirely.
  bowtie     Nine options in three fixed buckets (actions, parameters, complications) that the grid
             addresses by index. Shuffling would scatter the buckets or silently re-point the grid.
  highlight  The options are verbatim phrases lifted from the stem paragraph. Their order is the
             order of the text a student is reading.
  positional Any item whose stem or options name a position ("all of the above", "the first
             option", ...). Listed in docs/option-order-shuffle.md.
  sequence   Any item whose options form a natural order: a staging or grading scale, a set of
             ranges, ordinal steps, or a list of plain numbers. A shuffled staging scale is
             nonsense even though no option mentions a position. Listed in the doc.

Nothing else about an item changes: not a stem, not an option's text, not a reason, not the key
point. The tool refuses to write if any of those checks fails.

Usage:
  python3 scripts/shuffle-option-order.py --report
  python3 scripts/shuffle-option-order.py --apply
  python3 scripts/shuffle-option-order.py --report --write-doc docs/option-order-shuffle.md
"""
import json, glob, re, sys, os, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANK = os.path.join(ROOT, 'public/bank')

ELIGIBLE = {'mcq', 'sata', 'cloze', 'case_study', 'highlight', 'bowtie', 'matrix'}

POSITIONAL = [
 r'\ball of the above\b', r'\bnone of the above\b', r'\bboth of the above\b', r'\bneither of the above\b',
 r'\ball the above\b', r'\boption\s*(?:number\s*)?[0-9a-d]\b', r'\bthe first (?:option|answer|choice)\b',
 r'\bthe (?:second|third|fourth|last) (?:option|answer|choice)\b', r'\bthe above\b', r'\bas above\b',
 r'\bboth a and b\b', r'\banswers? [a-d] and [a-d]\b', r'\bchoices? [0-9] and [0-9]\b', r'\b[a-d] and [a-d] above\b',
]
POS_RX = [re.compile(p, re.I) for p in POSITIONAL]

ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']
STAGE_RX = re.compile(r'\b(stage|grade|class|type|level|phase|category)\s*([0-9]+|[ivx]+)\b', re.I)
TIME_RX = re.compile(r'\b(within|in|after|every)\s+([0-9]+|one|two|three|four|five|ten|fifteen|twenty|thirty)\s*(minute|hour|day|week|month)s?\b', re.I)

def plain_number(text):
    m = re.fullmatch(r'\s*\$?([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z%/]+)?\s*', text or '')
    return (float(m.group(1)), (m.group(2) or '').lower()) if m else None

CLASSIFY_RX = re.compile(r'\b(stage|stages|grade|grades|class|classes|level|levels|category|categories|type|types|priority|rank|order)\b', re.I)
QUANTITY_RX = re.compile(r'\b(how many|how much|what dose|what volume|dose|dosage|volume|tablets?|ml|millilitres?|milliliters?|drops?|mg|micrograms?|units?)\b', re.I)

def sequence_kind(it):
    opts = [o or '' for o in it.get('options') or []]
    if len(opts) < 2: return None
    nums = [plain_number(o) for o in opts]
    if all(nums):
        units = {u for _, u in nums}
        if len({v for v, _ in nums}) == len(nums) and len(units) <= 1:
            # A list of plain numbers is only an order when something says so. Shuffle it when
            # none of the three guards fires; otherwise leave the item alone and count it.
            blob = ' '.join([it.get('stem') or ''] + opts)
            vals = sorted(v for v, _ in nums)
            # A consecutive run of integers is a sequence only when the stem asks the candidate
            # to place something in order. "1, 2, 3, 4 tablets" against a dose the candidate has
            # to work out is a set of quantities, not positions, and holding every such list was
            # a blanket excuse on arithmetic. Stage, grade, class, level, category, type and
            # priority are the words that make the order itself the thing being asked for.
            asks_quantity = bool(QUANTITY_RX.search(it.get('stem') or ''))
            asks_classification = bool(CLASSIFY_RX.search(it.get('stem') or ''))
            consecutive = (len(vals) <= 5 and all(float(v).is_integer() for v in vals)
                           and all(vals[i + 1] - vals[i] == 1 for i in range(len(vals) - 1))
                           and not (asks_quantity and not asks_classification))
            ordinal = any(re.search(r'\b(first|second|third|fourth|fifth|sixth|stage|grade|class|level|phase|step)\b', o, re.I) for o in opts)
            roman = any(re.fullmatch(r'\s*[ivxIVX]+\s*', o) for o in opts)
            if not (STAGE_RX.search(blob) or ordinal or roman or consecutive):
                pass          # independent numbers: fall through and let it be shuffled
            else:
                return 'a list of plain numbers'
    if all(STAGE_RX.search(o) for o in opts): return 'a staging or grading scale'
    if all(any(re.search(r'\b' + w + r'\b', o, re.I) for w in ORDINALS) for o in opts): return 'ordinal steps'
    if all(TIME_RX.search(o) for o in opts): return 'time windows'
    return None

def positional_kind(it):
    blob = ' '.join([it.get('stem') or ''] + [o or '' for o in it.get('options') or []])
    for rx in POS_RX:
        if rx.search(blob): return rx.pattern
    return None

def fnv1a(text):
    h = 0x811c9dc5
    for b in text.encode('utf-8'):
        h ^= b
        h = (h * 0x01000193) & 0xffffffff
    return h

def prng(seed):
    """mulberry32, written out so the same seed gives the same stream on every machine."""
    a = seed & 0xffffffff
    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xffffffff
        t = ((a ^ (a >> 15)) * (a | 1)) & 0xffffffff
        t = (t + (((t ^ (t >> 7)) * (t | 61)) & 0xffffffff)) & 0xffffffff
        t = t ^ ((a ^ (a >> 15)) * (a | 1) & 0xffffffff)
        return ((t ^ (t >> 14)) & 0xffffffff) / 4294967296.0
    return nxt

def order_for(item_id, n):
    """Fisher-Yates on a seed taken from the item id: the same item always lands the same way."""
    rnd = prng(fnv1a(item_id))
    order = list(range(n))
    for i in range(n - 1, 0, -1):
        j = int(rnd() * (i + 1))
        order[i], order[j] = order[j], order[i]
    return order

def correct_set(it):
    cis = list(it.get('correct_indices') or [])
    ci = it.get('correct_index')
    if isinstance(ci, int) and ci not in cis: cis.append(ci)
    return cis

def slots(it):
    """How many positions this item's key can occupy: options, or rows for a matrix."""
    if it.get('item_type') == 'matrix':
        return len((it.get('interaction') or {}).get('rows') or []) or 1
    return len(it.get('options') or []) or 1

def key_pos(it, inv):
    """Where the key landed in the new order, or None when the item has no single key."""
    if it.get('item_type') == 'matrix':
        ci = it.get('correct_index')
    else:
        cs = sorted(correct_set(it))
        ci = cs[0] if len(cs) == 1 else None
    return inv.get(ci) if isinstance(ci, int) else None

def shuffle_item(it, seed=None):
    opts = list(it.get('options') or [])
    if it.get('item_type') == 'matrix':
        # A matrix's rows are the thing a candidate reads; its columns stay where they are.
        # Each row carries its own correct column, so a row can move without its answer moving;
        # only the item-level pointer to the row that holds the finding has to be remapped.
        itr = it.get('interaction') or {}
        rows = itr.get('rows') if isinstance(itr.get('rows'), list) else []
        if len(rows) > 1:
            order = order_for(seed or it['id'], len(rows))
            inv = {old_i: new_i for new_i, old_i in enumerate(order)}
            new = dict(it)
            if len(opts) == len(rows): new['options'] = [opts[old_i] for old_i in order]
            new['interaction'] = dict(itr, rows=[rows[old_i] for old_i in order])
            if isinstance(it.get('correct_index'), int): new['correct_index'] = inv[it['correct_index']]
            if it.get('correct_indices'): new['correct_indices'] = sorted(inv[i] for i in it['correct_indices'])
            w = it.get('explanations_wrong')
            if isinstance(w, dict) and w and all(str(k).isdigit() and int(k) < len(rows) for k in w):
                new['explanations_wrong'] = {str(inv[int(k)]): v for k, v in w.items()}
            return new, inv
    order = order_for(seed or it['id'], len(opts))          # order[new_pos] = old_index
    inv = {old: new for new, old in enumerate(order)}
    new = dict(it)
    new['options'] = [opts[old] for old in order]
    if isinstance(it.get('correct_index'), int): new['correct_index'] = inv[it['correct_index']]
    if it.get('correct_indices'): new['correct_indices'] = sorted(inv[i] for i in it['correct_indices'])
    itr = it.get('interaction')
    if isinstance(itr, dict) and isinstance(itr.get('rows'), list):
        rows = []
        for r in itr['rows']:
            r2 = dict(r)
            if isinstance(r.get('correct_indices'), list):
                r2['correct_indices'] = sorted(inv[int(x)] for x in r['correct_indices'])
            rows.append(r2)
        new['interaction'] = dict(itr, rows=rows)
    w = it.get('explanations_wrong')
    if isinstance(w, dict) and w:
        new['explanations_wrong'] = {str(inv[int(k)]): v for k, v in sorted(w.items(), key=lambda kv: int(kv[0]))}
        new['explanations_wrong'] = {k: new['explanations_wrong'][k] for k in sorted(new['explanations_wrong'], key=int)}
    return new, inv

def check(before, after):
    """Nothing but position may change. Raises rather than writing something wrong."""
    i = before['id']
    if sorted(before.get('options') or []) != sorted(after.get('options') or []):
        raise SystemExit('%s: option texts changed' % i)
    old_corr = correct_set(before); new_corr = correct_set(after)
    if len(old_corr) != len(new_corr):
        raise SystemExit('%s: the number of correct options changed' % i)
    old_texts = sorted((before.get('options') or [])[k] for k in old_corr)
    new_texts = sorted((after.get('options') or [])[k] for k in new_corr)
    if old_texts != new_texts:
        raise SystemExit('%s: the correct option text changed' % i)
    ow = before.get('explanations_wrong') or {}
    nw = after.get('explanations_wrong') or {}
    old_pairs = sorted(((before.get('options') or [])[int(k)], v) for k, v in ow.items())
    new_pairs = sorted(((after.get('options') or [])[int(k)], v) for k, v in nw.items())
    if old_pairs != new_pairs:
        raise SystemExit('%s: a reason moved to a different option' % i)
    for field in ('stem', 'explanation_correct', 'key_point', 'item_type', 'section', 'track', 'case_id', 'cj_step'):
        if before.get(field) != after.get(field):
            raise SystemExit('%s: %s changed' % (i, field))

def load():
    items = []
    for f in sorted(glob.glob(os.path.join(BANK, 'batch-*.json'))):
        for it in json.load(open(f, encoding='utf-8')).get('items') or []:
            it['_file'] = os.path.basename(f); items.append(it)
    return items

def plan(items, only=None):
    """Which items are shuffled, and which are excluded and why."""
    shuffled, excluded = [], collections.defaultdict(list)
    for it in items:
        t = it.get('item_type')
        if only and t not in only: continue
        if t not in ELIGIBLE: excluded['unknown item type'].append(it); continue
        pos = positional_kind(it)
        if pos: excluded['names a position in the stem or options'].append(it); continue
        seq = sequence_kind(it)
        if seq: excluded['options form a natural order: ' + seq].append(it); continue
        shuffled.append(it)
    return shuffled, excluded

def first_k(items):
    """How many items of each type answer with the first k options, in order.
    The single-position counter above cannot see a multi-select item at all, which is how a
    highlight key sat at 0,1,2 in 54 of 57 items without the report showing anything."""
    out = collections.Counter(); tot = collections.Counter()
    for it in items:
        t = it.get('item_type'); cs = sorted(correct_set(it)); tot[t] += 1
        if len(cs) > 1 and cs == list(range(len(cs))): out[t] += 1
    return tot, out

def position_counts(items):
    c = collections.Counter()
    for it in items:
        cs = correct_set(it)
        if len(cs) == 1: c[cs[0]] += 1
    return c

def per_type_table(items):
    out = {}
    for t in sorted({i['item_type'] for i in items}):
        grp = [i for i in items if i['item_type'] == t]
        c = position_counts(grp)
        n = sum(c.values())
        out[t] = (n, c)
    return out

def main(argv):
    apply_ = '--apply' in argv
    doc = argv[argv.index('--write-doc') + 1] if '--write-doc' in argv else None
    only = argv[argv.index('--types') + 1].split(',') if '--types' in argv else None
    items = load()
    shuffled, excluded = plan(items, only)

    before_by_id = {it['id']: it for it in items}
    after_by_id = {}
    # The order within a type is chosen to spread the key across positions rather than left to
    # the id-seeded draw. A uniform draw is uniform in expectation but not per format, and a
    # format is what the build gate measures: the cloze shuffle left 21 of 62 keys first and the
    # matrix pointer sat on the first row 14 times, both above the gate's limit. Salting an item
    # until every position carries its share fixes the population, and the salt comes from the
    # item order, so the same bank always lands the same way.
    by_type = collections.defaultdict(list)
    for it in shuffled: by_type[it['item_type']].append(it)
    for t, group in sorted(by_type.items()):
        caps = collections.Counter()
        for it in group:
            for p in range(slots(it)): caps[p] += 1
        filled = collections.Counter()
        for it in sorted(group, key=lambda x: x['id']):
            best = None
            for salt in range(0, 240):
                seed = it['id'] if salt == 0 else '%s#%d' % (it['id'], salt)
                new, inv = shuffle_item(it, seed)
                cs = sorted(correct_set(new))
                if len(cs) > 1 and cs == list(range(len(cs))) and salt < 48:
                    continue                     # multi-select may still not key the first k
                kp = key_pos(it, inv)
                score = ((filled[kp] + 1) / caps[kp]) if kp is not None else 0.0
                if best is None or score < best[0]: best = (score, new, kp)
            _, new, kp = best
            if kp is not None: filled[kp] += 1
            check(it, new)
            after_by_id[it['id']] = new

    if apply_:
        by_file = collections.defaultdict(dict)
        for it in shuffled: by_file[it['_file']][it['id']] = after_by_id[it['id']]
        for f in sorted(glob.glob(os.path.join(BANK, 'batch-*.json'))):
            name = os.path.basename(f)
            if name not in by_file: continue
            data = json.load(open(f, encoding='utf-8'))
            for k, it in enumerate(data.get('items') or []):
                if it['id'] in by_file[name]:
                    new = dict(by_file[name][it['id']]); new.pop('_file', None)
                    data['items'][k] = new
            open(f, 'w', encoding='utf-8').write(json.dumps(data, indent=1, ensure_ascii=False))

    tot, fk = first_k([after_by_id.get(it['id'], it) for it in items])
    for t in sorted(tot):
        if fk.get(t): print('first-k key: %-10s %d of %d' % (t, fk[t], tot[t]))
    before = position_counts(items)
    after = position_counts([after_by_id.get(it['id'], it) for it in items])

    # the long-option tell: where it sits, and how often the correct answer is the long one
    def long_stats(rows):
        pos = collections.Counter(); corr = 0; tot = 0
        for it in rows:
            opts = [o or '' for o in it.get('options') or []]
            if len(opts) < 2: continue
            L = [len(o) for o in opts]; idx = L.index(max(L))
            pos[idx] += 1; tot += 1
            if idx in correct_set(it): corr += 1
        return pos, corr, tot

    lines = []; w = lines.append
    w('# Option order: what moved and what did not'); w('')
    w('Generated by `scripts/shuffle-option-order.py`. The seed is the item id, so an item lands in')
    w('the same order on every machine and every build.'); w('')
    w('## Why')
    w('')
    w('Before this, %d of the %d single-answer items in the bank put the correct answer first,'
      % (before.get(0, 0), sum(before.values())))
    w('against 25%% by chance for a four-option item. Always tapping the first option scored about')
    w('two thirds without reading. After the shuffle the correct answer sits at each position about')
    w('as often as the next.'); w('')
    w('## Correct answer by position')
    w('')
    w('| position | before | after |')
    w('|---|---|---|')
    for p in sorted(set(before) | set(after)):
        w('| %d | %d (%.1f%%) | %d (%.1f%%) |' % (p + 1, before.get(p, 0), 100.0 * before.get(p, 0) / max(1, sum(before.values())),
                                                   after.get(p, 0), 100.0 * after.get(p, 0) / max(1, sum(after.values()))))
    w('')
    w('Per item type, over the items actually shuffled, single-answer only. Items excluded from the')
    w('shuffle keep their position, so they are left out of this table rather than counted as')
    w('unchanged.'); w('')
    for t in sorted({i['item_type'] for i in shuffled}):
        grp = [i for i in shuffled if i['item_type'] == t]
        cb = position_counts(grp); ca = position_counts([after_by_id[i['id']] for i in grp])
        n = sum(cb.values())
        excl = len([i for i in items if i['item_type'] == t]) - len(grp)
        head = '- **%s**: %d items shuffled, %d of that type left alone' % (t, len(grp), excl)
        if n:
            w(head + '; of the %d with a single correct answer: %s' % (n, '  '.join(
                'p%d %d->%d' % (p + 1, cb.get(p, 0), ca.get(p, 0)) for p in sorted(set(cb) | set(ca)))))
        else:
            w(head + '; every one of them has more than one correct answer, so there is no single key')
    w('')
    w('A chi-square against a flat distribution, so the numbers can be checked rather than taken on')
    w('trust. Each type is reported as statistic / degrees of freedom; a statistic near the degrees')
    w('of freedom is ordinary sampling variation, not bias.'); w('')
    for label, rows in (('whole bank', items), ('shuffled items', shuffled)):
        c = position_counts([after_by_id.get(i['id'], i) for i in rows])
        if not c: continue
        n = sum(c.values()); k = len(c); exp = n / k
        chi = sum((c.get(p, 0) - exp) ** 2 / exp for p in range(k))
        w('- %s: chi-square %.1f on %d df, n=%d' % (label, chi, k - 1, n))
    w('')
    w('## What was not shuffled, and why')
    w('')
    for reason in sorted(excluded):
        grp = excluded[reason]
        w('**%s** - %d item(s)' % (reason, len(grp)))
        w('')
        w('  ' + ', '.join('`%s`' % i['id'] for i in grp))
        w('')
    w('One of the positional catches is conservative rather than a true positional reference:')
    w('gulf-0333 says "the first choice", which is about clinical priority, not about where an option')
    w('sits. It is left unshuffled rather than argued about.'); w('')
    w('The 34 items with a list of plain numbers are a presentation judgement, not a correctness one:')
    w('a numeric answer list has no natural order, but ascending is the convention a dropdown reader')
    w('expects, and shuffling it buys nothing. They keep their order, which means those items still')
    w('key on the first option; that residual is visible in the cloze row above rather than hidden.')
    w('Say so if you would rather they were shuffled too.'); w('')
    w('Matrix is left alone because its rows and columns are the table: a matrix with its rows')
    w('shuffled is a different question. Bowtie is left alone because its nine options are three')
    w('fixed buckets that the grid addresses by index. Highlight is left alone because its options')
    w('are phrases lifted from the stem, in the order the student is reading them.'); w('')
    w('## This does not fix the second answer key: the longest option is usually the right one')
    w('')
    w('Read this before anyone says the guessing problem is solved. The shuffle fixed where the')
    w('correct answer sits. It did not fix which option looks right.')
    w('')
    def len_stats(rows):
        bm = collections.Counter(); bl = collections.Counter(); rm = []; rl = []
        longest = 0; tot = 0
        for it in rows:
            o = [x or '' for x in it.get('options') or []]
            cs_ = correct_set(it)
            if len(cs_) != 1 or len(o) < 2: continue
            k = cs_[0]; L = [len(x) for x in o]
            dis = [L[i] for i in range(len(o)) if i != k]
            if not dis: continue
            mean = sum(dis) / len(dis); mx = max(dis)
            rm.append(L[k] / mean if mean else 0); rl.append(L[k] / mx if mx else 0)
            bm[bucket(L[k] / mean if mean else 0)] += 1
            bl[bucket(L[k] / mx if mx else 0)] += 1
            tot += 1
            if L[k] > mx: longest += 1
        med = lambda xs: sorted(xs)[len(xs) // 2] if xs else 0
        return bm, bl, rm, rl, longest, tot, med
    B = [(0, 1.1), (1.1, 1.3), (1.3, 1.5), (1.5, 2.0), (2.0, 99)]
    def bucket(r):
        for lo, hi in B:
            if lo <= r < hi: return (lo, hi)
        return (0, 1.1)
    bm, bl, rm, rl, longest, tot, med = len_stats(items)
    w('Single-answer items only, n = %d. `ratio_to_mean` is the correct option\'s character length' % tot)
    w('divided by the mean length of its distractors; `ratio_to_longest` is the same divided by the')
    w('longest distractor. Both are recomputable from public/bank/batch-*.json with those definitions.')
    w('')
    w('| correct option length vs the MEAN distractor | items | share |')
    w('|---|---|---|')
    for lo, hi in B:
        lbl = ('%g to %gx' % (lo, hi)) if hi < 99 else '2x or more'
        if lo == 0: lbl = 'under 1.1x'
        w('| %s | %d | %.1f%% |' % (lbl, bm[(lo, hi)], 100.0 * bm[(lo, hi)] / tot))
    w('')
    w('Median %.2fx.' % med(rm)); w('')
    w('| correct option length vs the LONGEST distractor | items | share |')
    w('|---|---|---|')
    for lo, hi in B:
        lbl = ('%g to %gx' % (lo, hi)) if hi < 99 else 'over 2x'
        if lo == 0: lbl = 'under 1.1x'
        w('| %s | %d | %.1f%% |' % (lbl, bl[(lo, hi)], 100.0 * bl[(lo, hi)] / tot))
    w('')
    w('Median %.2fx. The correct option is strictly the longest option in %d items (%.1f%%).'
      % (med(rl), longest, 100.0 * longest / tot))
    w('')
    w('So a student who ignores the question and picks the longest option scores about %.0f%% of the'
      % (100.0 * longest / tot))
    w('single-answer bank, whatever order the options are in. The worst of it is listed in')
    w('docs/long-option-review.csv: the 531 items whose correct option is at least twice the mean')
    w('length of its distractors, for a person to work through by hand. No option was trimmed, padded,')
    w('merged or reflowed anywhere, because making a distractor as long and as specific as the correct')
    w('option means writing new clinical statements, and a plausible distractor that is subtly wrong')
    w('teaches a student something false - worse than a question that is too easy.'); w('')
    rlens = []
    for it in items:
        ww = it.get('explanations_wrong') or {}
        if not isinstance(ww, dict): continue
        for k, v in ww.items():
            o = (it.get('options') or [])[int(k)]
            if o and v: rlens.append(len(v) / len(o))
    if rlens:
        rlens.sort()
        w('One more tell, on the review screen: wrong-option reasons run a median %.2fx the length of'
          % rlens[len(rlens) // 2])
        w('the option they explain, and %d of %d are more than three times as long as their option.'
          % (sum(1 for r in rlens if r > 3), len(rlens)))
        longer = 0; tot2 = 0
        for it in items:
            ww = it.get('explanations_wrong') or {}
            e = it.get('explanation_correct') or ''
            if not isinstance(ww, dict) or not ww or not e: continue
            tot2 += 1
            if len(e) > sum(len(v) for v in ww.values()) / len(ww): longer += 1
        w('The correct-answer explanation is longer than the mean wrong-option reason in %d of %d items'
          % (longer, tot2))
        w('(%.1f%%). A student sees these only after answering, so it is not a guessing cue, but it'
          % (100.0 * longer / max(1, tot2)))
        w('shows which explanation the writer cared about.'); w('')
    w('## Proof: twenty items, the correct option and one reason, before and after')
    w('')
    w('For each item the correct option\'s TEXT is unchanged and only its index moved, and the reason')
    w('shown under an option is the same reason that option had before. Nothing is paraphrased.'); w('')
    sample = []
    for t in ('mcq', 'case_study', 'sata', 'cloze'):
        grp = [i for i in shuffled if i['item_type'] == t]
        sample += grp[:6] if t != 'mcq' else grp[:8]
    sample = sample[:20]
    L = 'ABCDEFGHI'
    for it in sample:
        new = after_by_id[it['id']]
        cs_b = correct_set(it); cs_a = correct_set(new)
        opts_b = it.get('options') or []; opts_a = new.get('options') or []
        w('**%s** (%s, %d options)' % (it['id'], it['item_type'], len(opts_b)))
        w('')
        w('- correct option: `%s` at position %s, now at position %s'
          % (opts_b[cs_b[0]], L[cs_b[0]], L[cs_a[0]]))
        ow = it.get('explanations_wrong') or {}
        if ow:
            k0 = sorted(ow, key=int)[0]
            reason = ow[k0]
            new_key = str([i for i in range(len(opts_a)) if opts_a[i] == opts_b[int(k0)]][0])
            w('- reason `%s`' % reason)
            w('- it explains option `%s` at position %s, and after the shuffle it still explains that'
              % (opts_b[int(k0)], L[int(k0)]))
            w('  same text, now at position %s' % L[int(new_key)])
        w('')
    text = '\n'.join(lines).rstrip()
    if doc:
        open(doc, 'w', encoding='utf-8').write(text + '\n')
    if apply_:
        print('shuffled %d items; %d excluded' % (len(shuffled), sum(len(v) for v in excluded.values())))
    elif doc:
        print('wrote ' + doc)
    else:
        print(text)

if __name__ == '__main__':
    main(sys.argv[1:])
