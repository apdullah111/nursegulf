#!/usr/bin/env python3
"""Hash the main text of the scholarship watch pages and compare with the baseline.

The rule this implements: a page is "moved" when the text a reader sees has changed.
HTML is not hashed (a cache-buster or an inline script tells nobody anything) and a
date is never inferred - the hash only says the page changed, a person says what it says.

Pipeline, in order, per page:
  1. drop elements matched by the page's own `drop` regexes (watch.json), for defects
     that duplicate CSS or script into visible text on that one host;
  2. strip comments, then script/style/noscript/svg blocks, then tags;
  3. unescape entities and collapse all whitespace to single spaces (nothing is trimmed:
     the baseline hashes were taken untrimmed and trimming would move every page once);
  4. apply every `normalise` rule in watch.json, in order;
  5. sha256 the text, and sha256 the same text with digits removed (the alpha hash -
     a counter or a rendered date moves the plain hash and leaves the alpha hash still,
     which is how a counter is told apart from a sentence).

Usage:
  scripts/scholarships-watch.py --baseline scholarships/watch.json [--report /tmp/now.json]
  scripts/scholarships-watch.py --baseline scholarships/watch.json --html-dir DIR --rebaseline OUT.json

--html-dir reads saved copies named <slug>.html instead of fetching, which is what the
proof runs use; the slug is url with every run of non-alphanumerics turned into '-'.
"""
import argparse, hashlib, html as H, json, os, re, sys, urllib.request

UA = ('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/126 Safari/537.36')


def slug(url):
    return re.sub(r'[^a-z0-9]+', '-', url.lower())[:90]


def text_of(doc, drop=()):
    for pat in drop:
        doc = re.sub(pat, ' ', doc, flags=re.S | re.I)
    doc = re.sub(r'(?is)<!--.*?-->', ' ', doc)
    for tag in ('script', 'style', 'noscript', 'svg', 'template'):
        doc = re.sub(r'(?is)<%s\b.*?</%s>' % (tag, tag), ' ', doc)
    doc = re.sub(r'(?is)<[^>]+>', ' ', doc)
    doc = H.unescape(doc)
    return re.sub(r'\s+', ' ', doc)


def hash_text(text, normalise):
    for rule in normalise:
        text = re.sub(rule['pattern'], rule['replace'], text)
    return (hashlib.sha256(text.encode()).hexdigest(),
            hashlib.sha256(re.sub(r'\d', '', text).encode()).hexdigest(),
            text)


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--baseline', required=True)
    ap.add_argument('--report')
    ap.add_argument('--html-dir')
    ap.add_argument('--rebaseline')
    ap.add_argument('--stamp')
    a = ap.parse_args()

    base = json.load(open(a.baseline, encoding='utf-8'))
    normalise = base.get('normalise') or []
    drops = base.get('drop') or []
    rows = []
    for page in base['pages']:
        url = page['url']
        rec = {'url': url}
        try:
            if a.html_dir:
                doc = open(os.path.join(a.html_dir, slug(url) + '.html'),
                           encoding='utf-8', errors='replace').read()
            else:
                doc = fetch(url)
            drop = [d['pattern'] for d in drops if d['url_contains'] in url]
            text = text_of(doc, drop)
            for marker in page.get('strip_after') or []:
                if marker in text:
                    text = text[:text.index(marker)]
            sha, sha_alpha, text = hash_text(text, normalise)
            rec.update(state='read', chars=len(text), sha256=sha,
                       sha256_alpha=sha_alpha, baseline_at=page.get('baseline_at'))
            rec['match'] = (sha == page.get('sha256'))
            rec['match_alpha'] = (sha_alpha == page.get('sha256_alpha'))
        except Exception as e:  # a refusal is recorded, never treated as an empty page
            rec.update(state='refused', reason=type(e).__name__, prev_state=page.get('state'),
                       baseline_at=page.get('baseline_at'), note=page.get('note'))
        rows.append(rec)

    read = [r for r in rows if r['state'] == 'read']
    moved = [r for r in read if not r.get('match')]
    refused = [r for r in rows if r['state'] == 'refused']
    print('pages %d  hashed %d  identical %d  moved %d  refused %d'
          % (len(rows), len(read), len(read) - len(moved), len(moved), len(refused)))
    for r in moved:
        print('  MOVED   %s  chars %s  alpha-match %s' % (r['url'], r.get('chars'), r.get('match_alpha')))
    for r in refused:
        print('  REFUSED %s  (%s)' % (r['url'], r.get('reason')))

    if a.report:
        json.dump(rows, open(a.report, 'w'), indent=1, ensure_ascii=False)

    if a.rebaseline:
        stamp = a.stamp
        for page in base['pages']:
            rec = next(r for r in rows if r['url'] == page['url'])
            if rec['state'] == 'read':
                page.update(sha256=rec['sha256'], sha256_alpha=rec['sha256_alpha'],
                            chars=rec['chars'], baseline_at=stamp, state='read')
                page.pop('reason', None)
            else:
                page.update(state='refused', reason=rec.get('reason'), baseline_at=page.get('baseline_at'))
        base['baseline_at'] = stamp
        json.dump(base, open(a.rebaseline, 'w'), indent=1, ensure_ascii=False)
        print('rebaselined %d pages at %s -> %s' % (len(base['pages']), stamp, a.rebaseline))


if __name__ == '__main__':
    main()
