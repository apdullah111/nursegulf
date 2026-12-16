#!/usr/bin/env python3
"""jobcheck.py - the two jobs checks that belong in every heartbeat.

1. THE SHELL RECORD. /jobs/ is client-rendered: the served HTML carries no listing. Record what each
   host actually serves - byte size and how many job titles appear in the bytes - so a crawler-only
   regression is visible in the record rather than assumed away. 16 Dec 2026: 31,205 B and 0 titles on
   pages.dev, and the same on github.io.

2. ONE LISTING, END TO END. Read the feed at check time (never a remembered id: the feed turns over
   daily and a stored id will point at a withdrawn job), rotate through the items by the minute, and
   fetch that item's own employer url. It passes only if the posting answers 200 and its body carries
   the employer name and a word from the title. The page a nurse actually lands on is the employer's
   posting; this is the link in the chain that can rot silently.

A third check lives in prometric_rows.py's shape and is not repeated here: the country view
(/jobs/?country=XX) is the only linkable jobs route. There is no per-listing route - /jobs/<id>/ is
404 on both hosts - so an individual listing cannot be linked to or rank.

Usage: python3 jobcheck.py [--json]
Exit: 0 both checks pass, 1 a listing failed, 3 NOT-RUN.
"""
import datetime
import json
import re
import sys
import urllib.request

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
FEED = 'https://nursegulf.pages.dev/jobs/index.json'
UA = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
                    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'}


def get(url, timeout=30):
    r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout)
    return r.status, r.read().decode('utf-8', 'replace')


def shell_record(host, base):
    try:
        st, html = get(base + '/jobs/')
    except Exception as e:
        return dict(host=host, status=None, bytes=0, titles=0, error=str(e))
    # Count title-shaped strings rather than trusting a marker: a job title in the served bytes is the
    # thing a crawler needs, and its absence is the finding.
    titles = len(re.findall(r'Registered Nurse|Staff Nurse|Charge Nurse|Nurse Manager', html, re.I))
    return dict(host=host, status=st, bytes=len(html), titles=titles)


def pick(feed, minute):
    """One item, rotating through every job in the feed by the minute, so every listing is reached
    over time rather than the same first row every cycle."""
    jobs = []
    for c in feed.get('countries') or []:
        for j in c.get('jobs') or []:
            if j.get('url'):
                jobs.append(j)
    if not jobs:
        return None, 0
    return jobs[minute % len(jobs)], len(jobs)


def check_listing(job):
    try:
        st, body = get(job['url'])
    except Exception as e:
        return dict(id=job['id'], url=job['url'], status=None, ok=False, why='fetch failed: %s' % str(e)[:90])
    employer_ok = job['employer'].split()[0].lower() in body.lower()
    word = [w for w in re.split(r'\W+', job['title']) if len(w) > 3] or [job['title']]
    title_ok = any(w.lower() in body.lower() for w in word)
    return dict(id=job['id'], url=job['url'], status=st, employer_ok=employer_ok, title_ok=title_ok,
                ok=(st == 200 and employer_ok and title_ok),
                why='' if (st == 200 and employer_ok and title_ok) else
                'status %s, employer %s, title %s' % (st, employer_ok, title_ok))


def main():
    now = datetime.datetime.now(datetime.timezone.utc)
    print('jobcheck: read %s' % now.strftime('%Y-%m-%dT%H:%M:%SZ'))
    bad = 0
    shells = []
    for host, base in HOSTS:
        s = shell_record(host, base)
        shells.append(s)
        if s.get('error'):
            print('  %-10s /jobs/ NOT-RUN: %s' % (host, s['error'][:80]))
            bad += 1
        else:
            print('  %-10s /jobs/ shell: %s %d B, %d job title(s) in the served bytes'
                  % (host, s['status'], s['bytes'], s['titles']))
    try:
        st, raw = get(FEED)
        feed = json.loads(raw)
    except Exception as e:
        print('  feed NOT-RUN: %s' % str(e)[:120])
        print('jobcheck: NOT-RUN')
        return 3
    minute = int(now.timestamp()) // 60
    job, total = pick(feed, minute)
    if not job:
        print('  feed holds no items')
        print('jobcheck: NOT-RUN')
        return 3
    r = check_listing(job)
    print('  listing %s (%d of %d in the feed, rotated by the minute) %s'
          % (job['id'], (minute % total) + 1, total, job['url']))
    print('  %-4s %s | %s | employer %s, title word %s'
          % ('PASS' if r['ok'] else 'FAIL', r['status'], job['title'][:40] + ' @ ' + job['employer'][:28],
             r.get('employer_ok'), r.get('title_ok')))
    if not r['ok']:
        bad += 1
        print('       %s' % r['why'])
    if '--json' in sys.argv:
        print(json.dumps({'shells': shells, 'listing': r, 'feed_generated_at': feed.get('generated_at')}, indent=1))
    print('jobcheck: %s' % ('shell recorded, listing resolves' if not bad else '%d check(s) failing' % bad))
    return 0 if not bad else 1


if __name__ == '__main__':
    sys.exit(main())
