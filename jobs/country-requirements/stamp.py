#!/usr/bin/env python3
"""Set built_at on every country requirement file to now.

A timestamp that does not move when the content does is worse than no timestamp, because it looks
like provenance (owner, 2026-12-09). Run this after any edit to a file in this directory, before
committing:

    python3 jobs/country-requirements/stamp.py            # stamps all *.json here
    python3 jobs/country-requirements/stamp.py DE.json     # stamps the ones named
"""
import datetime, json, pathlib, sys

here = pathlib.Path(__file__).resolve().parent
now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')
targets = [here / a for a in sys.argv[1:]] or sorted(here.glob('*.json'))
for p in targets:
    d = json.loads(p.read_text())
    old = d.get('built_at')
    if old == now:
        print(f'{p.name}: already {now}')
        continue
    d['built_at'] = now
    p.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
    print(f'{p.name}: {old} -> {now}')
