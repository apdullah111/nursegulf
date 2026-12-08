#!/usr/bin/env python3
"""
Re-key the bank's wrong-option reasons from a positional array to a keyed object.

One-off audit tool, kept in the tree so the mapping can be re-derived and re-checked.

WHY. public/bank/batch-*.json carried `explanations_wrong` as a bare array of three reasons,
and the loader mapped that array onto the wrong options in option order. That is only right
when the array happens to be written in option order, and for a third of the bank it is not:
gulf-0215 in batch-08 lists option 3's reason first, then option 1's, then option 2's. The
renderer then prints each reason under the wrong option, so the review screen teaches a
student the wrong reason for the wrong option, on a study site where that reads as authority.

WHAT THIS DOES. For every item it decides which option each existing reason argues against,
by scoring every reason against every wrong option on shared rare words, numbers and a small
table of plain-English paraphrases, then taking the best one-to-one assignment. It writes the
result as {"1": "...", "3": "..."} keyed by option index, so no code has to infer anything
from position again.

WHAT IT NEVER DOES. It never writes a reason, never edits one, never reorders an option. Each
item's reason texts are the same strings before and after; only the key changes. Reasons that
cannot be tied to an option with confidence are dropped for that item, so the item ships with
no wrong-option reasons rather than a possibly-wrong one. Every such item is listed in
docs/wrong-option-rekey.md with the reason it could not be settled.

Matrix items are not touched: their explanations_wrong is one note per ROW, not per option,
and is renamed row_notes so the two shapes can never be confused.

Run it against the array data it was written for. Run against already-migrated data it reports
each item as already keyed and decides nothing.

Usage:
  python3 scripts/rekey-wrong-explanations.py --report          # decide, write nothing
  python3 scripts/rekey-wrong-explanations.py --apply           # rewrite public/bank/batch-*.json
  python3 scripts/rekey-wrong-explanations.py --report --write-doc docs/wrong-option-rekey.md
"""
import json, glob, re, math, itertools, collections, sys, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BANK = os.path.join(ROOT, 'public/bank')

STOP = set("""a an the is are was were be been being of to in on at by for with from as into than then that this these those it its their his her he she they them you your we our i
and or but if not no nor so because while when where which who whom what why how all any both each few more most other some such own same too very can could may might must shall should will would do does did done have has had having also just about after before during over under
option options answer choice choices client patient nurse question following best""".split())

# Plain-English paraphrase pairs: the wording a reason uses -> the wording an option uses.
# Matching machinery only; nothing here asserts anything clinical.
SYN = [
 ('antihypertensive','blood pressure'),('hypokalaemia','potassium'),('hyperkalaemia','potassium'),
 ('analgesia','pain'),('analgesic','pain'),('opioid','pain'),('escalating analgesia','second dose'),
 ('antiplatelet','aspirin'),('ambulate','walk'),('ambulating','walk'),('ambulation','walk'),
 ('oral','mouth'),('mouth','oral'),('breastfeed','feed'),('feeding','feed'),('feeds','feed'),
 ('dextrose','glucose'),('restraint','restrain'),('restraints','restrain'),
 ('immobilisation','immobilis'),('immobilised','immobilis'),('immobilise','immobilis'),
 ('intravenous','iv'),('iv','intravenous'),('subcutaneous','subcut'),('intramuscular','im'),
 ('bradycardia','slow'),('tachycardia','fast'),('hypotension','low blood pressure'),
 ('hypertension','high blood pressure'),('hypoxia','oxygen'),('hypoxic','oxygen'),
 ('oxygenation','oxygen'),('saturation','oxygen'),('respiratory','breathing'),('breathing','respiratory'),
 ('dyspnoea','breathless'),('breathlessness','breathless'),('breathless','dyspnoea'),
 ('temperature','fever'),('pyrexia','fever'),('fever','temperature'),
 ('haemorrhage','bleed'),('hemorrhage','bleed'),('bleeding','bleed'),('bleed','haemorrhage'),
 ('thrombose','clot'),('thrombosis','clot'),('embolus','embolism'),('emboli','embolism'),
 ('peritonitis','peritoneum'),('perforation','perforat'),('perforated','perforat'),
 ('ischaemia','ischaemic'),('ischemia','ischaemic'),('ischemic','ischaemic'),
 ('fasciotomy','compartment'),('compartment','fasciotomy'),
 ('seizure','seizure'),('convulsion','seizure'),('anticonvulsant','seizure'),
 ('withhold','hold'),('withholding','hold'),('withheld','hold'),('holding','hold'),('held','hold'),
 ('discontinue','stop'),('discontinuing','stop'),('discontinued','stop'),('stopping','stop'),('stopped','stop'),('cease','stop'),
 ('postpone','wait'),('postponing','wait'),('postponed','wait'),('delaying','wait'),('delayed','wait'),('waiting','wait'),
 ('administer','give'),('administering','give'),('administered','give'),('giving','give'),('given','give'),
 ('reassess','recheck'),('reassessing','recheck'),('reassessed','recheck'),('reassessment','recheck'),
 ('reevaluate','recheck'),('rechecking','recheck'),('rechecked','recheck'),
 ('notify','notify'),('notifying','notify'),('notified','notify'),('report','notify'),('reporting','notify'),('reported','notify'),('inform','notify'),
 ('reduced','reduce'),('reducing','reduce'),('reduction','reduce'),('lower','reduce'),('lowering','reduce'),
 ('increase','increase'),('increasing','increase'),('increased','increase'),('raise','increase'),('raising','increase'),
 ('resume','restart'),('restarting','restart'),('restart','resume'),
 ('assessing','assess'),('assessed','assess'),('assessment','assess'),('evaluate','assess'),('evaluating','assess'),('evaluation','assess'),
 ('monitoring','monitor'),('monitored','monitor'),
 ('documenting','document'),('documented','document'),('documentation','document'),
 ('explaining','explain'),('explained','explain'),('explanation','explain'),
 ('ignoring','ignore'),('ignored','ignore'),('dismissing','ignore'),
 ('omitting','omit'),('omitted','omit'),('skipping','omit'),('skipped','omit'),
 ('delegating','delegate'),('delegated','delegate'),
 ('continuing','continue'),('continued','continue'),
 ('nothing','none'),('none','none'),
 ('daily','day'),('weekly','week'),('monthly','month'),('hourly','hour'),('nightly','night'),('yearly','year'),
 ('quick','fast'),('quickest','fast'),('quicker','fast'),('rapid','fast'),('speed','fast'),
 ('near','close'),('nearest','close'),('proximity','close'),
 ('ask','request'),('asked','request'),('asking','request'),
 ('amount','much'),('amounts','much'),('volume','much'),
 ('accurate','valid'),('accuracy','valid'),
]
SYNMAP = collections.defaultdict(set)
for a, b in SYN: SYNMAP[a].add(b)

SUF = ['ation','ition','tion','sion','ment','ness','ance','ence','ity','ies','ied','ing','ed','es','s','ly','al','ive','ous','ate']
def root(w):
    if w in SYNMAP: return sorted(SYNMAP[w])[0]
    for _ in range(2):
        for suf in SUF:
            if len(w) - len(suf) >= 4 and w.endswith(suf):
                w = w[:-len(suf)]; break
        else: break
    if w.endswith('e') and len(w) > 4: w = w[:-1]
    return w

NUMW = {'one':1,'two':2,'three':3,'four':4,'five':5,'six':6,'seven':7,'eight':8,'nine':9,'ten':10,
 'eleven':11,'twelve':12,'thirteen':13,'fourteen':14,'fifteen':15,'sixteen':16,'seventeen':17,
 'eighteen':18,'nineteen':19,'twenty':20,'thirty':30,'forty':40,'fifty':50,'sixty':60,
 'seventy':70,'eighty':80,'ninety':90,'hundred':100,'half':0.5,'twice':2,'double':2,'quarter':0.25}

def rawtoks(text):
    t = text.lower().replace('\u2019', "'").replace('\u2013', '-').replace('\u2014', '-')
    return [m.group(0).rstrip('.,') for m in re.finditer(r"[a-z0-9]+(?:[.,][0-9]+)?", t)]

def toks(text):
    out = []; prev = None
    for w in rawtoks(text):
        if re.fullmatch(r'\d+(?:[.,]\d+)?', w):
            w = w.replace(',', ''); out.append('#' + w); prev = w; continue
        if w in NUMW:
            out.append('#' + str(NUMW[w])); prev = None; continue
        if w in STOP or len(w) < 2: prev = None; continue
        out.append(root(w))
        for syn in SYNMAP.get(w, ()): out.append(root(syn))
        if prev: out.append('~' + prev + '_' + w)
        prev = w
    return out

def tri(a, b):
    A = {a[i:i+3] for i in range(len(a)-2)} or {a}
    B = {b[i:i+3] for i in range(len(b)-2)} or {b}
    return 2*len(A & B)/(len(A)+len(B)) if A and B else 0.0

def build_idf(docs):
    df = collections.Counter()
    for d in docs:
        for w in set(d): df[w] += 1
    N = len(docs)
    return {w: math.log(1.0 + N/(1.0 + c)) for w, c in df.items()}

def wt(ts, idf):
    c = collections.Counter(ts)
    return {w: (1 + math.log(n)) * idf.get(w, 1.0) for w, n in c.items()}

def softscore(rv, ov):
    if not rv or not ov: return 0.0
    num = 0.0
    for w, wv in rv.items():
        if w in ov: num += wv * ov[w]; continue
        best = 0.0
        for u, uv in ov.items():
            if u.startswith('#') or w.startswith('#'): continue
            s = tri(w, u)
            if s >= 0.62 and s > best: best = s
        if best: num += wv * best * 0.8
    nr = math.sqrt(sum(v*v for v in rv.values())); no = math.sqrt(sum(v*v for v in ov.values()))
    return num/(nr*no) if nr and no else 0.0

def nums(ts): return {t for t in ts if t.startswith('#')}

GAP, MINTOP = 0.008, 0.02

def reasons_of(it):
    """The item's reason texts, whichever shape the data is in: the old positional array, or the
    keyed object this tool writes. A re-run on migrated data reads the keys, not the array order."""
    w = it.get('explanations_wrong')
    if isinstance(w, dict):
        return [w[k] for k in sorted(w, key=int)]
    return list(w or [])

def correct_set(it):
    ci = it.get('correct_index'); cis = set(it.get('correct_indices') or [])
    if ci is not None: cis.add(ci)
    return cis

def distractors(it):
    opts = it.get('options') or []
    return [i for i in range(len(opts)) if i not in correct_set(it)]

def scores(it, idf):
    opts = it.get('options') or []
    rs = [toks(r) for r in reasons_of(it)]
    D = distractors(it)
    ovs = {i: wt(toks(opts[i]), idf) for i in range(len(opts))}
    S = []
    for rt in rs:
        rv = wt(rt, idf); rn = nums(rt); row = {}
        for i in D:
            s = softscore(rv, ovs[i])
            on = nums(toks(opts[i]))
            if rn and on and (rn & on): s += 0.20*len(rn & on)
            row[i] = s
        S.append(row)
    return S, D

def decide(it, idf):
    S, D = scores(it, idf)
    k = len(S)
    if k == 0: return {'perm': None, 'D': D, 'why': 'no reasons'}
    perms = list(itertools.permutations(D, k))
    if not perms: return {'perm': None, 'D': D, 'why': 'no wrong options to attach to'}
    scored = sorted(((sum(S[a][p[a]] for a in range(k)), p) for p in perms), reverse=True)
    tot, best = scored[0]; tot2 = scored[1][0] if len(scored) > 1 else 0.0
    clear = sum(1 for a in range(k) if S[a][best[a]] > 0 and S[a][best[a]] >= max(S[a].values()) - 1e-9)
    d = {'perm': list(best), 'D': D, 'tot': round(tot, 3), 'gap': round(tot - tot2, 3), 'clear': clear}
    if tot < MINTOP: return dict(d, perm=None, why='no wording in any reason matches any option')
    if tot - tot2 < GAP: return dict(d, perm=None, why='best pairing not clearly ahead of the next-best pairing')
    if clear < k - 1: return dict(d, perm=None, why='too few reasons point at an option on their own')
    return d

def load():
    items = []
    for f in sorted(glob.glob(os.path.join(BANK, 'batch-*.json'))):
        data = json.load(open(f, encoding='utf-8'))
        for it in data.get('items') or []:
            it['_file'] = os.path.basename(f); items.append(it)
    docs = []
    for it in items:
        for o in it.get('options') or []: docs.append(toks(o))
        for r in it.get('explanations_wrong') or []: docs.append(toks(r))
    return items, build_idf(docs)

def content_flags(it, idf):
    """Reasons that look misfiled or wrong for their option, reported but never touched."""
    opts = it.get('options') or []
    corr = correct_set(it)
    D = distractors(it)
    if not D: return []
    # a cloze whose options are bare numbers has no wording to compare, and a reason naming a number
    # would match the correct option by coincidence; there is nothing to flag there
    if opts and all(re.fullmatch(r'\d+(?:[.,]\d+)?', (o or 'x').strip()) for o in opts): return []
    flags = []
    ovs = {i: wt(toks(opts[i]), idf) for i in range(len(opts))}
    for r in reasons_of(it):
        rt = toks(r); rv = wt(rt, idf)
        sd = max((softscore(rv, ovs[i]) for i in D), default=0.0)
        sc = max((softscore(rv, ovs[i]) for i in corr), default=0.0)
        if sc >= 0.45 and sc > 3.0*max(sd, 1e-9):
            flags.append(('its wording is much closer to the correct option than to any wrong one', r))
    return flags

def main(argv):
    apply = '--apply' in argv
    doc = None
    if '--write-doc' in argv: doc = argv[argv.index('--write-doc')+1]
    items, idf = load()

    decisions = {}
    per_type = collections.defaultdict(lambda: collections.Counter())
    undetermined, flags, empty_after = [], [], []
    for it in items:
        t = it.get('item_type')
        per_type[t]['items'] += 1
        if t == 'matrix':
            per_type[t]['row notes (not re-keyed)'] += 1
            continue
        if not (it.get('explanations_wrong') or []):
            per_type[t]['no reasons in the bank'] += 1; continue
        if isinstance(it['explanations_wrong'], dict):
            per_type[t]['already keyed (run against migrated data)'] += 1; continue
        d = decide(it, idf)
        decisions[it['id']] = d
        if d['perm'] is None:
            per_type[t]['undetermined -> no reasons'] += 1
            undetermined.append((it, d))
            continue
        per_type[t]['decided'] += 1
        if d['perm'] == list(d['D']):
            per_type[t]['already in option order'] += 1
        else:
            per_type[t]['re-keyed (array was out of order)'] += 1
        if len(d['perm']) < len(d['D']):
            per_type[t]['a wrong option with no reason'] += 1
        for f in content_flags(it, idf): flags.append((it['id'], t) + f)

    if apply:
        for f in sorted(glob.glob(os.path.join(BANK, 'batch-*.json'))):
            data = json.load(open(f, encoding='utf-8'))
            changed = False
            for it in data.get('items') or []:
                if it.get('item_type') == 'matrix':
                    if 'explanations_wrong' in it:
                        it['row_notes'] = it.pop('explanations_wrong'); changed = True
                    continue
                old = it.get('explanations_wrong')
                if old is None: continue
                if not isinstance(old, list):
                    raise SystemExit('refusing: %s explanations_wrong is not an array' % it['id'])
                d = decisions.get(it['id'])
                new = {}
                if d and d['perm']:
                    for a, i in enumerate(d['perm']):
                        new[str(i)] = old[a]
                    new = {k: new[k] for k in sorted(new, key=int)}
                    # nothing invented, nothing edited: same strings, different keys
                    if sorted(new.values()) != sorted(x for x in old if x):
                        raise SystemExit('refusing: %s would lose or change a reason' % it['id'])
                elif not (d and d['perm'] is None):
                    raise SystemExit('refusing: %s has no decision' % it['id'])
                # an undetermined item ships empty on purpose: every reason is dropped together
                it['explanations_wrong'] = new
                changed = True
            if changed:
                open(f, 'w', encoding='utf-8').write(json.dumps(data, indent=1, ensure_ascii=False))

    lines = []
    w = lines.append
    w('# Wrong-option reasons: re-key report')
    w('')
    w('Generated by `scripts/rekey-wrong-explanations.py`. Every count below is from the bank as')
    w('shipped, not from a sample.')
    w('')
    w('Each item\'s `explanations_wrong` is now an object keyed by option index. The array it')
    w('replaced was mapped onto the wrong options in option order, which taught the wrong reason')
    w('for the wrong option wherever the array was written out of order.')
    w('')
    w('## Per item type')
    w('')
    for t in sorted(per_type):
        w('**%s** (%d items)' % (t, per_type[t]['items']))
        w('')
        for k, v in per_type[t].most_common():
            if k != 'items': w('- %s: %d' % (k, v))
        w('')
    tot_items = sum(per_type[t]['items'] for t in per_type)
    decided = sum(per_type[t]['decided'] for t in per_type)
    und = sum(per_type[t]['undetermined -> no reasons'] for t in per_type)
    w('Across %d items, %d had their reasons re-keyed to the option each one argues against and' % (tot_items, decided))
    w('%d could not be settled and now carry no wrong-option reasons. Matrix items are not' % und)
    w('re-keyed: their notes are one per row, and are renamed `row_notes`.')
    w('')
    w('## Items shipped with no wrong-option reasons')
    w('')
    w('Each line names the item and why its reasons could not be tied to an option. Nothing was')
    w('guessed: an empty explanation is a small loss, a wrong one teaches an error.')
    w('')
    for it, d in undetermined:
        w('- `%s` (%s, %s): %s' % (it['id'], it.get('item_type'), it['_file'], d['why']))
        for r in reasons_of(it):
            w('    - not settled: "%s"' % r)
    w('')
    w('## Reasons that look wrong for their option (reported, not changed)')
    w('')
    w('This is a wording instrument, not a clinical review. It flags a reason whose wording sits')
    w('much closer to the correct option than to any wrong one, which usually means the reason was')
    w('filed against the wrong option or argues for the right answer. A reason can be clinically')
    w('wrong and still pass it, so this is a shortlist to read, not a verdict.')
    w('')
    if not flags: w('None found.')
    for f in flags:
        if len(f) == 4:
            w('- `%s` (%s): %s' % (f[0], f[1], f[2]))
            w('    - "%s"' % f[3])
        else:
            w('- `%s`: %s' % (f[0], f[1]))
    w('')
    text = '\n'.join(lines).rstrip()
    if doc:
        open(doc, 'w', encoding='utf-8').write(text + '\n')
    if not apply:
        print(text if not doc else 'wrote ' + doc)
    else:
        print('applied: %d decided, %d undetermined, %d flags' % (decided, und, len(flags)))

if __name__ == '__main__':
    main(sys.argv[1:])
