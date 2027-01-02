#!/usr/bin/env python3
"""Drop course rows whose credit has expired, and refuse a feed that still carries one.

WHY (main, 2 January 2027). courses/index.json has stated this rule for weeks, in its own
`credit_expiry_rule` field: "scripts/prune_expired.py drops any row whose credit_expires is before
the run date". The script did not exist. So the rule was prose, and on 2 January the served feed
still carried two CDC "You Call the Shots" modules whose credit expired 2026-12-31 - on both hosts,
from a feed generated that morning. The page told a nurse a course carried accredited credit that
had expired two days earlier, and the only reason it was found at all is that someone looked.

The rule is now here, it is called by the daily writer (scripts/courses_refresh.py), and
scripts/check-credit-expiry.mjs fails a build if an expired row reaches the tree - so the next
expiry (14 February) is caught by a gate rather than by a person reading the page.

Usage:
    python3 scripts/prune_expired.py --file courses/index.json            # drop and write
    python3 scripts/prune_expired.py --file courses/index.json --dry-run  # say what would go
    python3 scripts/prune_expired.py --file courses/index.json --check    # exit 1 if anything is expired
    python3 scripts/prune_expired.py --self-test                          # planted cases, no file needed
"""
import argparse
import datetime as dt
import json
import sys

FIELD = "credit_expires"


def parse_date(value):
    """A YYYY-MM-DD date, or None when the value is absent/empty. Raises on anything unparseable."""
    if value is None:
        return None
    text = str(value).strip()[:10]
    if not text:
        return None
    return dt.date.fromisoformat(text)


def prune(rows, today):
    """(kept, dropped, malformed) for one run.

    * dropped: the row prints a credit expiry before `today`, so the credit it advertises is gone.
    * kept: no expiry printed (open-access, or the provider does not date its credit), or an expiry
      today or later. An expiry of today is still live: the provider says the credit runs through it.
    * malformed: a value that is not a date. It is NOT silently kept and NOT silently dropped - a row
      whose date cannot be read is a data fault, and the caller must fail on it rather than guess.
    """
    kept, dropped, malformed = [], [], []
    for row in rows:
        raw = row.get(FIELD)
        try:
            when = parse_date(raw)
        except ValueError:
            malformed.append({"id": row.get("id"), FIELD: raw})
            kept.append(row)
            continue
        if when is not None and when < today:
            dropped.append({"id": row.get("id"), "title": row.get("title"), FIELD: when.isoformat()})
            continue
        kept.append(row)
    return kept, dropped, malformed


def self_test():
    """Both directions, because a prune that is only ever run on nothing to prune is not a prune."""
    today = dt.date(2027, 1, 2)
    rows = [
        {"id": "expired", "title": "Credit ran out", FIELD: "2026-12-31"},
        {"id": "live", "title": "Credit still good", FIELD: "2027-02-14"},
        {"id": "expires-today", "title": "Last day", FIELD: "2027-01-02"},
        {"id": "no-expiry", "title": "Open access", FIELD: None},
        {"id": "missing", "title": "Field absent"},
        {"id": "broken", "title": "Not a date", FIELD: "soon"},
    ]
    kept, dropped, malformed = prune(rows, today)
    fails = 0

    def check(desc, got, want):
        nonlocal fails
        if got == want:
            print(f"  ok   {desc}")
        else:
            print(f"  FAIL {desc}: got {got!r}, want {want!r}")
            fails += 1

    check("an expired row is dropped", [d["id"] for d in dropped], ["expired"])
    check("a live row stays", "live" in [r["id"] for r in kept], True)
    check("an expiry of today still counts as live", "expires-today" in [r["id"] for r in kept], True)
    check("a null expiry stays", "no-expiry" in [r["id"] for r in kept], True)
    check("an absent field stays", "missing" in [r["id"] for r in kept], True)
    check("an unreadable date is reported, not silently dropped", [m["id"] for m in malformed], ["broken"])
    check("nothing is lost: kept + dropped == rows in", len(kept) + len(dropped), len(rows))

    print("self-test:", "PASS" if fails == 0 else f"FAIL ({fails})")
    return 0 if fails == 0 else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="courses/index.json")
    ap.add_argument("--date", default=None, help="run date (YYYY-MM-DD); defaults to today, UTC")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--check", action="store_true",
                    help="report and exit 1 if any row is expired; write nothing")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()

    if args.self_test:
        return self_test()

    today = dt.date.fromisoformat(args.date) if args.date else dt.datetime.now(dt.timezone.utc).date()

    with open(args.file, encoding="utf-8") as f:
        feed = json.load(f)
    rows = feed.get("courses") or []
    kept, dropped, malformed = prune(rows, today)

    if malformed:
        for m in malformed:
            print(f"FAIL {args.file}: {m['id']} carries {FIELD}={m[FIELD]!r}, which is not a date - "
                  f"the expiry cannot be judged, so this is a data fault and not a keep", file=sys.stderr)
        return 1

    if args.check:
        if dropped:
            for d in dropped:
                print(f"FAIL expired: {d['id']} - {d['title']} - credit expired {d[FIELD]} (run date {today})",
                      file=sys.stderr)
            print(f"FAIL {args.file}: {len(dropped)} row(s) advertise credit that has expired", file=sys.stderr)
            return 1
        print(f"{args.file}: {len(rows)} rows, none expired at {today}")
        return 0

    if not dropped:
        print(f"{args.file}: {len(rows)} rows, none expired at {today}; nothing to prune")
        return 0

    for d in dropped:
        print(f"dropped: {d['id']} - {d['title']} - credit expired {d[FIELD]}")
    if args.dry_run:
        print("--dry-run set: nothing written.")
        return 0

    feed["courses"] = kept
    feed["credit_prune"] = {
        "at": today.isoformat(),
        "rule": f"a row whose {FIELD} is before the run date is dropped: the credit it advertises has expired",
        "dropped": dropped,
    }
    with open(args.file, "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {args.file}: {len(kept)} rows (dropped {len(dropped)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
