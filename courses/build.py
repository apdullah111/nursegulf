#!/usr/bin/env python3
"""Emit the courses feeds from courses/source.json.

    python3 courses/build.py            # writes public/courses/index.json and public/providers/index.json
    python3 courses/build.py --check    # writes nothing, exits 1 if either file is out of date

Rules this build keeps, because the page's value is that every row was read rather than guessed:

  * courses/source.json is the only place a course is written down. Both feeds come out of it, so
    the page and the provider view cannot disagree about the same course.
  * the rows go to the wire exactly as source.json stores them. The live feed is snake_case with
    `topics` as one phrase, and src/courses.ts reads that shape today; the build does not restyle
    it, because a shape change would alter what the page prints for rows that are already right.
  * public/providers/index.json is a fold of the same rows: one row per provider, with that
    provider's courses nested under it and the provider-level facts carried from source.json,
    each with its stated/unknown status.
  * a field marked "unknown" means the provider publishes nothing on that point. The build never
    fills it, and nothing downstream may infer it from what a provider is generally known to accept.
  * generated_at comes from source.json, so a rebuild that changes no row changes no byte. That is
    what lets a scheduled job commit only when a reader would see something different.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE = os.path.join(HERE, 'source.json')
FEED = os.path.join(ROOT, 'public', 'courses', 'index.json')
PROVIDERS = os.path.join(ROOT, 'public', 'providers', 'index.json')

NOTE = ("One row per provider, with that provider's courses nested. A field whose status is "
        "'unknown' means the provider publishes nothing on that point; nothing here is inferred "
        "from what a provider is generally known to accept.")

# ENGLISH ONLY. The site is English-only by the owner's rule (8 December) and a row that declares
# no language, or a language other than English, is not English. The same rule is in
# scripts/courses_refresh.py, which is the writer of the served feed; it is here too so a row
# written down in courses/source.json cannot reach the feed by this path either. The drop is
# printed with the provider every time, so a non-English source shows up as a number in the build
# log rather than as Devanagari on the page.
ENGLISH = 'English'


def english_only(rows):
    kept, dropped = [], []
    for row in rows:
        declared = [(f, str(row.get(f) or '').strip()) for f in ('language', 'card_language')
                    if f in row]
        if declared and all(v.lower() == ENGLISH.lower() for _, v in declared):
            kept.append(row)
        else:
            dropped.append((row.get('provider'), declared))
    return kept, dropped


def report_dropped(dropped):
    if not dropped:
        print('courses: every row declares English; nothing dropped')
        return
    by = {}
    for provider, declared in dropped:
        lang = ', '.join(sorted(v or 'not declared' for _, v in declared)) or 'not declared'
        by[(provider, lang)] = by.get((provider, lang), 0) + 1
    for (provider, lang), n in sorted(by.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        print('courses: dropped %d row(s) from %s - language %s' % (n, provider, lang))
    print('courses: dropped %d non-English row(s) in total' % len(dropped))


def build():
    src = json.load(open(SOURCE, encoding='utf-8'))
    rows, dropped = english_only(src['courses'])
    report_dropped(dropped)
    feed = {'generated_at': src['generated_at'], 'courses': rows}

    by = {}
    for r in rows:
        by.setdefault(r['provider'], []).append(r)

    providers = []
    for name, courses in by.items():
        meta = src.get('providers', {}).get(name)
        if meta is None:
            raise SystemExit('courses/source.json has no provider entry for %r' % name)
        row = dict(meta)
        row['provider'] = name
        row['course_count'] = len(courses)
        row['courses'] = courses
        row.setdefault('last_checked', max(c.get('last_checked', '') for c in courses))
        providers.append(row)

    prov = {'generated_at': src['generated_at'], 'note': NOTE, 'providers': providers}
    return feed, prov


def main():
    feed, prov = build()
    check = '--check' in sys.argv[1:]
    stale = []
    for path, doc in ((FEED, feed), (PROVIDERS, prov)):
        text = json.dumps(doc, ensure_ascii=False, indent=1) + '\n'
        rel = os.path.relpath(path, ROOT)
        if check:
            try:
                same = open(path, encoding='utf-8').read() == text
            except FileNotFoundError:
                same = False
            if not same:
                print('out of date: %s' % rel)
                stale.append(rel)
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'w', encoding='utf-8').write(text)
        n = len(doc.get('courses') or doc.get('providers') or [])
        print('wrote %s (%d %s)' % (rel, n, 'rows' if 'courses' in doc else 'providers'))
    if check:
        if stale:
            sys.exit(1)
        print('feeds are up to date')


if __name__ == '__main__':
    main()
