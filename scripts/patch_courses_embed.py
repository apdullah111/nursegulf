#!/usr/bin/env python3
"""Re-embed courses/index.json into courses/index.html.

The built page carries a build-time copy of the courses feed inside
<script type="application/json" id="ng-courses-feed">, keyed by
"courses/index.json". A stale copy renders the old list with no error and no
network request, so the feed and the copy must move together.

Usage (from the repo root):
    python3 scripts/patch_courses_embed.py

Idempotent: it reads courses/index.json and rewrites the embed to match it.
Prints the row count and generated_at it wrote, and fails if they disagree.
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
FEED = ROOT / "courses" / "index.json"
PAGE = ROOT / "courses" / "index.html"
MARKER = re.compile(r'(<script type="application/json" id="ng-courses-feed">)(.*?)(</script>)', re.S)

feed = json.loads(FEED.read_text(encoding="utf-8"))
html = PAGE.read_text(encoding="utf-8")
m = MARKER.search(html)
if not m:
    sys.exit("embed marker not found in courses/index.html")

embed = json.loads(m.group(2))
embed["courses/index.json"] = feed
payload = json.dumps(embed, ensure_ascii=False, separators=(",", ":"))
PAGE.write_text(html[:m.start(2)] + payload + html[m.end(2):], encoding="utf-8")

check = json.loads(MARKER.search(PAGE.read_text(encoding="utf-8")).group(2))["courses/index.json"]
if len(check["courses"]) != len(feed["courses"]) or check["generated_at"] != feed["generated_at"]:
    sys.exit("verification failed: embed does not match the feed")
print(f"embedded {len(check['courses'])} courses, generated_at {check['generated_at']}")
