#!/usr/bin/env python3
"""Daily provenance pass over courses/index.json.

What this job does, and what it deliberately does not do:

* It re-resolves every row's source URL and records the outcome. "ok" means the
  URL answered; it does NOT mean the contact hours or the certificate wording
  were read again. That is why a row's own `last_checked` is left alone: it is
  the date the row's facts were read, and only a person re-reading the page can
  move it.
* It re-stamps `generated_at` (when this file was built) and writes a
  `verification` block (when the links were last re-resolved, and how each one
  answered). Those two answer different questions, and collapsing them is how a
  feed ends up looking fresh while nothing behind it was checked.
* A host that refuses an automated request (403, 406, 429) has not told us the
  course is gone. Those rows keep their state.
* A page that answers 404 or 410 is flagged for review, never deleted: a
  provider moving a URL is not the same as a course ending, and silently
  dropping a row changes what a nurse is offered.
* A sweep that reaches almost nothing writes nothing and fails, so a bad
  network day cannot look like a fresh feed.

Usage:
    python3 scripts/courses_refresh.py --file courses/index.json
    python3 scripts/courses_refresh.py --file courses/index.json --limit 5 --dry-run
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/122.0 Safari/537.36")
BLOCKED = {403, 406, 429, 451}
GONE = {404, 410}
# Rows that must answer before a sweep is allowed to commit. 70 rows at the
# time of writing; a sweep that reaches fewer than this is treated as a bad
# network day rather than as news about the feed.
MIN_REACHED_RATIO = 0.6

# ENGLISH ONLY, READ FROM THE ROW'S OWN FIELD. The site is English-only by the owner's rule
# (8 December), and "we could not tell" is not English: a row that declares no language, or any
# language other than English, comes off the feed here rather than on the page. Every row also
# carries card_language for the card's own wording, and a row that declares English in one field
# and another language in the other is not English either, so both are read.
#
# The drop is logged with the provider and the language it declared, every time, because the next
# non-English source has to arrive as a number in this sweep's log and the step summary, not as
# Devanagari on a nurse's listing. Nothing is dropped silently: the count and each provider's
# share are printed, and the rows themselves are recorded in the feed's language_filter block so
# a later reader can see what left and why.
ENGLISH = "English"


def english_only(rows):
    kept, dropped = [], []
    for row in rows:
        declared = []
        for field in ("language", "card_language"):
            if field in row:
                declared.append((field, str(row.get(field) or "").strip()))
        if declared and all(value.lower() == ENGLISH.lower() for _, value in declared):
            kept.append(row)
        else:
            dropped.append({
                "id": row.get("id"),
                "provider": row.get("provider"),
                "declared": {f: v for f, v in declared} or None,
            })
    return kept, dropped


def report_dropped(dropped, where="courses"):
    if not dropped:
        print(f"{where}: every row declares English; nothing dropped")
        return
    by = {}
    for row in dropped:
        lang = ", ".join(sorted(v or "not declared" for v in (row["declared"] or {}).values())) \
            if row["declared"] else "not declared"
        by[(row["provider"], lang)] = by.get((row["provider"], lang), 0) + 1
    for (provider, lang), n in sorted(by.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        print(f"{where}: dropped {n} row(s) from {provider} - language {lang}")
    print(f"{where}: dropped {len(dropped)} non-English row(s) in total")


def probe(url, timeout):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en",
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return "ok", r.status
    except urllib.error.HTTPError as e:
        if e.code in BLOCKED:
            return "blocked", e.code
        if e.code in GONE:
            return "gone", e.code
        return "unreachable", e.code
    except Exception:
        return "unreachable", None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="courses/index.json")
    ap.add_argument("--timeout", type=int, default=15)
    ap.add_argument("--limit", type=int, default=0, help="only probe the first N rows (testing)")
    ap.add_argument("--delay", type=float, default=0.3, help="seconds between requests")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--filter-only", action="store_true",
                    help="apply the English-only rule to the feed and write it; no network")
    args = ap.parse_args()

    feed = json.load(open(args.file, encoding="utf-8"))
    now = datetime.now(ZoneInfo("Africa/Cairo")).replace(microsecond=0).isoformat()
    kept, dropped = english_only(feed["courses"])
    report_dropped(dropped)
    feed["courses"] = kept

    if args.filter_only:
        if not dropped:
            print("--filter-only: nothing to drop; nothing written.")
            return 0
        feed["generated_at"] = now
        feed["written_by"] = "scripts/courses_refresh.py --filter-only (English-only rule)"
        feed["language_filter"] = {
            "at": now,
            "rule": "a row stays only when every language field it declares is English",
            "dropped": dropped,
        }
        with open(args.file, "w", encoding="utf-8") as f:
            json.dump(feed, f, ensure_ascii=False, indent=1)
            f.write("\n")
        print(f"wrote {args.file}: {len(feed['courses'])} rows, generated_at {now}")
        return 0

    rows = feed["courses"]
    if args.limit:
        rows = rows[: args.limit]

    counts = {"ok": 0, "blocked": 0, "gone": 0, "unreachable": 0}
    gone, unreachable = [], []
    for row in rows:
        state, code = probe(row["url"], args.timeout)
        counts[state] += 1
        if state == "gone":
            gone.append({"id": row["id"], "url": row["url"], "status": code})
        elif state == "unreachable":
            unreachable.append({"id": row["id"], "url": row["url"], "status": code})
        print(f"{state:12s} {str(code or ''):>4s}  {row['id']}")
        time.sleep(args.delay)

    reached = counts["ok"] + counts["blocked"]
    summary = {
        "at": now,
        "rows": len(rows),
        "ok": counts["ok"],
        "blocked": counts["blocked"],
        "gone": counts["gone"],
        "unreachable": counts["unreachable"],
        "note": ("ok means the source URL answered. It does not mean the contact hours or the "
                 "certificate wording were re-read; a row's own last_checked carries that date."),
    }
    print(json.dumps(summary, indent=1))

    if args.limit:
        print("--limit set: nothing written.")
        return 0
    if reached < MIN_REACHED_RATIO * len(rows):
        print(f"refusing to commit: only {reached} of {len(rows)} rows answered", file=sys.stderr)
        return 1
    if args.dry_run:
        print("--dry-run set: nothing written.")
        return 0

    feed["generated_at"] = now
    feed["written_by"] = "feeds-refresh.yml (refresh-courses job)"
    feed["verification"] = summary
    if dropped:
        feed["language_filter"] = {
            "at": now,
            "rule": "a row stays only when every language field it declares is English",
            "dropped": dropped,
        }
    if gone or unreachable:
        feed["needs_review"] = {"at": now, "gone": gone, "unreachable": unreachable}
    else:
        feed.pop("needs_review", None)
    with open(args.file, "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {args.file}: {len(feed['courses'])} rows, generated_at {now}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
