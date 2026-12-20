#!/usr/bin/env python3
"""htmlparity.py - do the two hosts serve the same HTML for the same route?

Why this exists. On 16 Dec 2026 the two hosts stamped the same deploy-source (d7c2184c8aaa) and served
the same JavaScript bundle - all 34 asset sizes agreed after normalisation - while /mock/, /plan/,
/ready/ and /cases/ differed by 1,563 bytes of HTML. The splash fix lived in the INLINE BOOT SCRIPT
inside index.html, not in any chunk, so a build before d7c2184 shipped the old inline condition with a
byte-identical bundle. Every bundle-level guard agreed, including hostparity, and the designer-credit
splash kept rendering on the main host's exam page.

That is the gap this instrument closes: it compares the PRERENDERED HTML per route, and it hashes the
inline scripts separately because that is where this defect lived.

What it compares, and what it deliberately does not:
- The base path (/nursegulf/) and the hashed asset filenames are normalised, exactly as hostparity does,
  and nothing else. Those two are deployment artefacts: the same source built for two hosts differs in
  both, and a comparison that did not normalise them would be red on every run.
- Everything else in the HTML is compared as served, including the inline boot script, the meta tags,
  the inline JSON and the prerendered markup.

The LAG rule, same as hostparity: a two-phase publish serves the new build on one host before the other,
so a route that differs while the hosts are a generation apart on the sweep stamps is printed as LAG and
does not fail. When both hosts are on the same generation, a differing route FAILS.

Population. By default the nine routes that matter most: the four client-rendered routes that carry the
boot splash, the four that pageink covers, and the homepage. --all walks the served sitemap instead,
which is the right run for a daily pass rather than a half-hourly one: 248 routes is 496 requests.

Usage: python3 htmlparity.py [--all] [--json]
Exit: 0 same HTML everywhere at one generation, 1 a route differs, 3 NOT-RUN.
"""
import difflib
import hashlib
import json
import os
import re
import sys
import time
import datetime
import urllib.request

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
CORE = ('/', '/mock/', '/plan/', '/ready/', '/cases/',
        '/documents/', '/forms/', '/about/', '/credits/')
UA = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
                    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'}
HASH = re.compile(rb'([A-Za-z0-9_./-]*?)-[A-Za-z0-9_-]{8}\.(js|css)\b')
INLINE = re.compile(rb'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', re.S)
STAMPB = re.compile(rb'last sweep \d+ \w+ \d+, \d\d:\d\d UTC')
# The feed clock. /courses/ and /events/ embed their feed's own generated_at in the inline JSON, and the
# two hosts carry the feed at different times - on 20 Dec 2026 pages.dev's copy was stamped 08:20:13
# Cairo and the mirror's 07:49:44 with every course row identical. Masked for the same reason as the
# sweep stamp: a clock is not the page, and an instrument that goes red on one is one people skip.
FEEDSTAMP = re.compile(rb'"(generated_at|build_at|built_at|verified_at|at)":"\d{4}-\d\d-\d\dT[0-9:.+Z-]+"')
STAMP = re.compile(r'last sweep (\d+ \w+ \d+, \d\d:\d\d) UTC')
MONTHS = {m: i + 1 for i, m in enumerate(
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])}
PUBLISH_WINDOW_MIN = 60   # a stamp skew younger than this is a publish in flight, not a divergence

# Bundle parity. On 20 Dec 2026 the two hosts were a publish apart - github.io served the new build,
# pages.dev the one before it - and this instrument printed "same" on all nine routes, because the
# change in that publish was client-side and every route's HTML matched. The line below answers a
# different question from the route table: are the two hosts running the same code? It is
# INFORMATIONAL and never fails the run, because the two hosts build separately and their chunk names
# and minifier names differ by construction; a line that went red on a minifier name is a line people
# learn to skip.
ENTRY_JS = re.compile(rb'assets/(index-[A-Za-z0-9_-]+\.js)')
ASSET_REF = re.compile(rb'[\w./-]*-[A-Za-z0-9_-]{8}\.(?:js|css)\b')
STRING = re.compile(rb'"(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\'')
IDENT = re.compile(rb'[A-Za-z_$][A-Za-z0-9_$]*')
MAX_DIFF_BYTES = 200 * 1024   # above this, a name-only verdict comes from the mask alone



def fetch(base, path):
    r = urllib.request.Request(base + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000),
                               headers=UA)
    with urllib.request.urlopen(r, timeout=45) as x:
        return x.read()


def normalise(body):
    """Base path, hashed asset names and feed clocks. Anything else left in is a real difference."""
    b = body.replace(b'/nursegulf/', b'/')
    return HASH.sub(rb'\1.\2', FEEDSTAMP.sub(rb'"\1":"<clock>"', b))


def inline_hash(norm):
    """Hash of the inline scripts, concatenated in document order.

    This is the field that would have caught 16 Dec: the splash fix changed the boot condition inside an
    inline script, so the bundle hash was identical on both hosts while this one was not.
    """
    # Of the NORMALISED body, for the same reason the body hash is: the inline scripts carry the base
    # path and the hashed asset names, so hashing them raw is red on every run for a difference that is
    # the deployment's own. Measured 16 Dec 2026: after pages.dev published the splash fix, every route
    # had identical normalised body hashes and identical block counts while the raw inline hashes still
    # differed - a false positive of exactly this kind, caught by the instrument contradicting itself.
    blocks = INLINE.findall(norm)
    return hashlib.sha256(b'\n'.join(blocks)).hexdigest()[:16], len(blocks)



def entry_of(body):
    """The entry chunk this HTML tells the browser to run, or None."""
    m = ENTRY_JS.search(body or b'')
    return m.group(1).decode() if m else None


def asset_refs(js):
    """Every asset this chunk references, as {name-without-hash: name-with-hash}."""
    refs = {}
    for m in ASSET_REF.finditer(js or b''):
        name = m.group(0).decode().split('/')[-1]
        stem = HASH.sub(rb'\1.\2', m.group(0)).decode().split('/')[-1]
        refs.setdefault(stem, name)
    return refs


def mask(js):
    """The chunk with every identifier in CODE masked, and string and template literals left alone.

    Two builds of the same source differ in minifier variable names - on 20 Dec 2026 Documents.js and
    jobs.js differed only as h against u and w against g - so identifiers are masked before the
    comparison. String contents, numbers, operators and structure stay, which is what a source change
    moves. A quote-matching regex is not enough here: minified template literals carry ${...} code with
    quotes inside it, and a regex that spans them hides the identifiers it should mask. This walks the
    bytes and tracks the quote state instead."""
    out = bytearray()
    i, n = 0, len(js or b'')
    stack = []          # one entry per open template literal: brace depth inside ${...}
    while i < n:
        c = js[i:i + 1]
        in_template_expr = bool(stack)
        if in_template_expr and c == b'}' and stack[-1] == 0:
            stack.pop()
            out += c
            i += 1
            continue
        if c in (b"'", b'"'):
            quote = c
            out += c
            i += 1
            while i < n:
                d = js[i:i + 1]
                out += d
                i += 1
                if d == b'\\' and i < n:
                    out += js[i:i + 1]
                    i += 1
                elif d == quote:
                    break
            continue
        if c == b'`':
            out += c
            i += 1
            while i < n:
                d = js[i:i + 1]
                if d == b'\\' and i + 1 < n:
                    out += js[i:i + 2]
                    i += 2
                    continue
                if d == b'`':
                    out += d
                    i += 1
                    break
                if d == b'$' and js[i + 1:i + 2] == b'{':
                    out += b'${'
                    i += 2
                    stack.append(0)
                    break
                out += d
                i += 1
            continue
        if stack and c == b'{':
            stack[-1] += 1
            out += c
            i += 1
            continue
        if c.isalpha() or c in (b'_', b'$'):
            j = i
            while j < n and (js[j:j + 1].isalnum() or js[j:j + 1] in (b'_', b'$')):
                j += 1
            out += b'_'
            i = j
            continue
        out += c
        i += 1
    return bytes(out)


def classify_pair(a, b):
    """'identical', 'renamed' (same code, different minifier names) or 'differs' (a content change).

    Identifier masking alone is not enough to call a pair renamed: a regex literal in minified code can
    swallow a stretch of code as if it were a string, and then renamed identifiers survive the mask.
    So the pair is called renamed when every region where the two masked bodies disagree is a run of
    identifier characters and nothing else - which is the property being asserted, name-only
    difference, checked directly rather than through a tokeniser's idea of what a string is. Above
    MAX_DIFF_BYTES the region walk is skipped for the cheap equality test, because a two-megabyte
    sequence comparison is not worth a half-hourly instrument's time."""
    if a == b:
        return 'identical'
    ma, mb = mask(a), mask(b)
    if ma == mb:
        return 'renamed'
    if max(len(ma), len(mb)) > MAX_DIFF_BYTES:
        return 'differs'
    # An identifier, or nothing: a digit run is a changed number, not a renamed variable.
    name_only = re.compile(rb'^(?:[A-Za-z_$][A-Za-z0-9_$]*)?$')
    sm = difflib.SequenceMatcher(None, ma, mb, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal':
            continue
        if not (name_only.match(ma[i1:i2]) and name_only.match(mb[j1:j2])):
            return 'differs'
    return 'renamed'


def walk_bundle(fetch_asset, entry, limit=250):
    """{stem: bytes} for every chunk reachable from an entry chunk; None for one that would not load."""
    seen, queue, out = set(), [entry], {}
    while queue and len(out) < limit:
        name = queue.pop()
        if name in seen:
            continue
        seen.add(name)
        try:
            js = fetch_asset(name)
        except Exception:
            js = None
        out[HASH.sub(rb'\1.\2', name.encode()).decode()] = js
        for ref in (asset_refs(js) if js else {}).values():
            if ref not in seen:
                queue.append(ref)
    return out


def bundle_parity(fetch_asset_a, entry_a, fetch_asset_b, entry_b):
    """Compare the two hosts' bundles by name stem. Informational: this never fails a run."""
    a = walk_bundle(fetch_asset_a, entry_a)
    b = walk_bundle(fetch_asset_b, entry_b)
    same, renamed, differs, unread = [], [], [], []
    for stem in sorted(set(a) & set(b)):
        if a[stem] is None or b[stem] is None:
            unread.append(stem)
            continue
        # Normalise the deployment's own artefacts before comparing: the base path and the hashed
        # asset names differ on every host and every build, and an import specifier carries the name.
        verdict = classify_pair(normalise(a[stem]), normalise(b[stem]))
        if verdict == 'identical':
            same.append(stem)
        elif verdict == 'renamed':
            renamed.append(stem)
        else:
            differs.append(stem)
    return {'entry_a': entry_a, 'entry_b': entry_b, 'common': len(set(a) & set(b)),
            'identical': same, 'renamed': renamed, 'differs': differs, 'unread': unread,
            'only_a': sorted(set(a) - set(b)), 'only_b': sorted(set(b) - set(a))}


def stamp_of(body):
    m = STAMP.search(body.decode('utf-8', 'replace'))
    return m.group(1) if m else None


def stamp_age_minutes(stamp, now_min):
    """Age of a page's own sweep stamp, or None when the route carries none."""
    m = re.match(r'(\d+) (\w+) (\d+), (\d\d):(\d\d)', stamp or '')
    if not m or m.group(2) not in MONTHS:
        return None
    t = datetime.datetime(int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)),
                          int(m.group(4)), int(m.group(5)), tzinfo=datetime.timezone.utc)
    return (now_min - t).total_seconds() / 60.0


def self_test():
    """The truth table for the bundle line, asserted. Exit 1 on FAIL."""
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok = ok and good
        print('  %s %-58s want %r, got %r' % ('PASS' if good else 'FAIL', name, want, got))

    a = b'function f(){const h=1;return h+2}var x="documents/";'
    renamed = b'function f(){const u=1;return u+2}var x="documents/";'
    changed = b'function f(){const h=1;return h+2}var x="documents/files/";'
    check('same code is identical', classify_pair(a, a), 'identical')
    check('minifier names only is renamed', classify_pair(a, renamed), 'renamed')
    check('a changed string is a content change', classify_pair(a, changed), 'differs')
    check('a changed number is a content change',
          classify_pair(b'return 460', b'return 461'), 'differs')

    # The control that makes the line worth having, stated on the real shape of the blindness: the
    # old comparison normalises hashed asset names away - correctly, because the two hosts hash
    # independently - so two pages that name different builds read as "same" to it. That is exactly
    # what happened at 07:43:19Z on 20 Dec 2026: nine routes "same" while the two hosts ran different
    # bundles. entry_of() is the field that names it.
    html_a = b'<script src="assets/index-AAA11111.js"></script><p>x</p>'
    html_b = b'<script src="assets/index-BBB22222.js"></script><p>x</p>'

    def old_rule(x, y):
        return hashlib.sha256(normalise(x)).hexdigest() == hashlib.sha256(normalise(y)).hexdigest()

    check('the old comparison calls two different builds same', old_rule(html_a, html_b), True)
    check('entry_of names the two builds apart',
          (entry_of(html_a), entry_of(html_b)), ('index-AAA11111.js', 'index-BBB22222.js'))

    # An entry that imports three chunks, as the real one does; the two hosts name them differently.
    ent_a = b'import"./One-aaaaaaaa.js";import"./Two-bbbbbbbb.js";import"./Three-cccccccc.js";'
    ent_b = b'import"./One-dddddddd.js";import"./Two-eeeeeeee.js";import"./Three-ffffffff.js";'

    def fetch_a(name):
        return {'index-11111111.js': ent_a, 'One-aaaaaaaa.js': a,
                'Two-bbbbbbbb.js': a, 'Three-cccccccc.js': a}[name]

    def fetch_b(name):
        return {'index-22222222.js': ent_b, 'One-dddddddd.js': a,
                'Two-eeeeeeee.js': renamed, 'Three-ffffffff.js': changed}[name]

    r = bundle_parity(fetch_a, 'index-11111111.js', fetch_b, 'index-22222222.js')
    check('bundle: the two identical chunks are counted', len(r['identical']), 2)
    check('bundle: the renamed chunk is named', r['renamed'], ['Two.js'])
    check('bundle: the changed chunk is named', r['differs'], ['Three.js'])
    check('bundle: the two entries are carried', (r['entry_a'], r['entry_b']),
          ('index-11111111.js', 'index-22222222.js'))
    check('bundle: every chunk is reachable from the entry', r['common'], 4)

    # The feed clock: two hosts carrying the same feed at different minutes must read as the same page,
    # and a row that actually changed must still read as different. Both asserted, because masking a
    # field is exactly how an instrument stops being able to see the thing it was meant to see.
    feed_a = b'<div id="f">{"generated_at":"2026-12-20T08:20:13+02:00","rows":125}</div>'
    feed_b = b'<div id="f">{"generated_at":"2026-12-20T07:49:44+02:00","rows":125}</div>'
    feed_c = b'<div id="f">{"generated_at":"2026-12-20T08:20:13+02:00","rows":124}</div>'
    check('a feed clock alone is not a difference', normalise(feed_a) == normalise(feed_b), True)
    check('the unmasked comparison calls it different', feed_a == feed_b, False)
    check('a changed row still differs', normalise(feed_a) == normalise(feed_c), False)

    print('self-test: %s' % ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


def main():
    routes = list(CORE)
    if '--all' in sys.argv:
        try:
            sm = fetch(HOSTS[0][1], '/sitemap.xml').decode('utf-8', 'replace')
            paths = re.findall(r'<loc>([^<]+)</loc>', sm)
            routes = sorted({re.sub(r'^https?://[^/]+(/nursegulf)?', '', p) or '/' for p in paths})
        except Exception as e:
            print('htmlparity: sitemap unreadable (%s) - NOT-RUN' % str(e)[:60])
            return 3
    if '--self-test' in sys.argv:
        return self_test()
    now_min = datetime.datetime.now(datetime.timezone.utc)
    rows, gens, bad = [], {}, 0
    for path in routes:
        row = {'route': path}
        for name, base in HOSTS:
            try:
                body = fetch(base, path)
            except Exception as e:
                row[name] = {'error': str(e)[:60]}
                bad += 1
                continue
            norm = normalise(body)
            ih, nblocks = inline_hash(norm)
            st = stamp_of(body)
            row[name] = {'bytes': len(body), 'norm_bytes': len(norm),
                         'sha': hashlib.sha256(norm).hexdigest()[:16], 'inline': ih, 'inline_blocks': nblocks,
                         'sha_nostamp': hashlib.sha256(STAMPB.sub(b'last sweep X UTC', norm)).hexdigest()[:16],
                         'stamp': st, 'stamp_age': stamp_age_minutes(st, now_min)}
            if st and name not in gens:
                gens[name] = st
        rows.append(row)
    level = len(gens) == 2 and gens.get('pages.dev') == gens.get('github.io')
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    print('htmlparity: question - does this route serve the same HTML on both hosts, and if not, is the'
          ' difference a publish in flight?')
    print('htmlparity: %d route(s), read %s' % (len(rows), now))
    print('  generations: %s' % (', '.join('%s %s' % (h, gens.get(h, 'no stamp')) for h, _ in HOSTS)))
    print('  %-16s %-22s %-22s %s' % ('route', 'pages.dev', 'github.io', 'verdict'))
    diffs = []
    for row in rows:
        a, b = row.get(HOSTS[0][0]) or {}, row.get(HOSTS[1][0]) or {}
        if 'error' in a or 'error' in b:
            print('  %-16s %-22s %-22s NOT-RUN (%s)' % (row['route'], a.get('error', '-')[:20], b.get('error', '-')[:20],
                                                        (a.get('error') or b.get('error'))[:40]))
            bad += 1
            continue
        same_html = a['sha'] == b['sha']
        same_inline = a['inline'] == b['inline']
        # A route that carries its own sweep stamp can explain its own difference: a publish moves one
        # host first, so a stamp skew younger than the publish window is LAG rather than a divergence.
        # This is the case main named: after a publish, pages.dev's /forms/ stamp is behind for a while
        # and the instrument must not cry wolf on a page behaving exactly as designed.
        skew = None
        if a.get('stamp_age') is not None and b.get('stamp_age') is not None:
            skew = abs(a['stamp_age'] - b['stamp_age'])
        # WHICH CAUSE. If the two pages are identical once the sweep-stamp sentence is masked, the
        # difference is that one host has not rebuilt since the last sweep - the page is the same, the
        # host is behind - and it must say so rather than reading as "these hosts serve different
        # builds". github.io builds on push and pages.dev builds on command, so this will be the common
        # case, and a reader who cannot tell the two apart will stop reading the line.
        stamp_only = a.get('sha_nostamp') == b.get('sha_nostamp')
        if same_html and same_inline:
            v = 'same'
        elif stamp_only and not same_html:
            behind = HOSTS[0][0] if (a.get('stamp_age') or 0) > (b.get('stamp_age') or 0) else HOSTS[1][0]
            v = ('STALE-HOST: %s not rebuilt since its sweep; same page otherwise (%s vs %s)'
                 % (behind, a.get('stamp') or 'no stamp', b.get('stamp') or 'no stamp'))
            diffs.append(row['route'])
        elif skew is not None and skew > 0 and skew <= PUBLISH_WINDOW_MIN:
            v = 'LAG (stamp skew %.0f min, inside the %d-min publish window)' % (skew, PUBLISH_WINDOW_MIN)
        elif same_html and not same_inline:
            v = 'INLINE DIFFERS'
            diffs.append(row['route'])
        elif level:
            v = 'DIFFERS'
            diffs.append(row['route'])
        else:
            v = 'LAG (a generation apart, informational)'
        # The inline block COUNT is on every line, agreeing or not: on 16 Dec the whole diagnosis was
        # six blocks against five, which is cheaper to read than any diff and would have caught it alone.
        print('  %-16s %-30s %-30s %s' % (
            row['route'],
            '%d B inl=%d %s' % (a['bytes'], a['inline_blocks'], a['sha'][:8]),
            '%d B inl=%d %s' % (b['bytes'], b['inline_blocks'], b['sha'][:8]),
            v))
        if not same_html:
            print('  %-16s inline hash %s/%s | normalised bytes %d vs %d (%+d)%s'
                  % ('', a['inline'], b['inline'], a['norm_bytes'], b['norm_bytes'],
                     b['norm_bytes'] - a['norm_bytes'],
                     '' if skew is None else ' | stamp skew %.1f min' % skew))
    if '--json' in sys.argv:
        json.dump({'at': now, 'rows': rows, 'generations': gens, 'diffs': diffs},
                  open('/tmp/htmlparity.json', 'w'), indent=1)
    if '--bundle' in sys.argv:
        # Informational, printed after the route table so it never changes an exit code.
        entries = {}
        for name, base in HOSTS:
            try:
                entries[name] = entry_of(fetch(base, '/'))
            except Exception:
                entries[name] = None
        if not all(entries.values()):
            print('htmlparity: bundle parity - NOT-RUN, no entry chunk named on %s'
                  % ', '.join(h for h, e in entries.items() if not e))
        else:
            def fetch_asset(base):
                def _get(name):
                    req = urllib.request.Request(base + '/assets/' + name, headers=UA)
                    with urllib.request.urlopen(req, timeout=45) as x:
                        return x.read()
                return _get
            try:
                r = bundle_parity(fetch_asset(HOSTS[0][1]), entries[HOSTS[0][0]],
                                  fetch_asset(HOSTS[1][1]), entries[HOSTS[1][0]])
                print('htmlparity: bundle parity (informational, never fails this run)')
                print('  %-10s %s' % (HOSTS[0][0], r['entry_a']))
                print('  %-10s %s' % (HOSTS[1][0], r['entry_b']))
                print('  %d chunk(s) reachable from both: %d identical, %d renamed only, %d differ in content'
                      % (r['common'], len(r['identical']), len(r['renamed']), len(r['differs'])))
                if r['renamed']:
                    print('  renamed only (same code, different minifier names): %s'
                          % ', '.join(r['renamed']))
                if r['differs']:
                    print('  content-different: %s' % ', '.join(r['differs']))
                if r['only_a'] or r['only_b']:
                    print('  reachable from one host only: %s'
                          % ', '.join(r['only_a'] + r['only_b']))
                if r['unread']:
                    print('  could not be read: %s' % ', '.join(r['unread']))
            except Exception as e:
                print('htmlparity: bundle parity - NOT-RUN (%s)' % str(e)[:60])
    if bad:
        print('htmlparity: %d route(s) could not be read - NOT-RUN for those' % bad)
        return 3
    if diffs:
        print('htmlparity: %d route(s) differ at one generation: %s' % (len(diffs), ', '.join(diffs)))
        print('  exit 1')
        return 1
    print('htmlparity: every route serves the same HTML at one generation')
    print('  exit 0')
    return 0


if __name__ == '__main__':
    sys.exit(main())
