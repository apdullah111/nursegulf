#!/usr/bin/env python3
"""For every served feed: generated_at, age against its own expected cadence, verdict.
Cadence source: .github/workflows in the repo (read 12 Dec 18:33). A feed with no scheduled
producer gets NO SCHEDULE - its age says nothing about health until someone defines a cadence."""
import json, urllib.request, datetime, sys
BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://nursegulf.pages.dev'
UA = {'User-Agent': 'Mozilla/5.0 Chrome/157'}
FEEDS = [
    ('jobs/index.json',              None,   'jobs-carry.yml: push on jobs paths + dispatch; producer is the jobs lane, no cron'),
    ('jobs/demonstrator/index.json', None,   'jobs-carry.yml: push on this path + dispatch; producer is the jobs lane, no cron'),
    ('courses/index.json',           5*3600, 'feeds-refresh.yml cron 0 */5 * * *'),
    ('events/index.json',            5*3600, 'feeds-refresh.yml cron 0 */5 * * *'),
    ('scholarships/index.json',      5*3600, 'feeds-refresh.yml cron 0 */5 * * *'),
]
now = datetime.datetime.now(datetime.timezone.utc)
for path, cadence, source in FEEDS:
    try:
        d = json.loads(urllib.request.urlopen(urllib.request.Request(BASE+'/'+path+'?cb=1', headers=UA), timeout=20).read())
        stamp = d.get('generated_at')
        t = datetime.datetime.fromisoformat(stamp.replace('Z', '+00:00'))
        age = (now - t).total_seconds()
        if cadence is None:
            verdict = 'NO SCHEDULE (age says nothing about health)'
        elif age <= cadence:
            verdict = 'healthy (inside its %dh cadence)' % (cadence // 3600)
        elif age <= cadence * 1.5:
            verdict = 'PAST its %dh cadence by %.1fh, inside the 1.5x tolerance' % (cadence // 3600, (age - cadence) / 3600)
        else:
            verdict = 'STALE against a %dh cadence, %.1fh over' % (cadence // 3600, (age - cadence) / 3600)
        print('%-32s %-26s age %5.1fh  %s' % (path, stamp, age / 3600, verdict))
        print('    cadence source: %s' % source)
    except Exception as e:
        print('%-32s FETCH/PARSE FAIL %s' % (path, str(e)[:60]))
