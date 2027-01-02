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


DATE_FIELDS = ("ends", "starts")


def last_stated_date(row):
    """The last date a row states, or None when it states none that can be read.

    EVENTS ARE NOT COURSES (main, 2 January 2027). A course carries one credit expiry; an event carries
    a run of dates, and a recurring series that started last month and runs to the end of next year must
    survive its first session. So the rule is "the last date the row states", taken from `ends` when it
    has one and `starts` otherwise - a finished single event goes, a series that is still running stays.
    """
    seen = []
    for field in DATE_FIELDS:
        raw = row.get(field)
        if raw is None or str(raw).strip() == "":
            continue
        try:
            seen.append(parse_date(raw))
        except ValueError:
            raise ValueError(f"{field}={raw!r}")
    return max(seen) if seen else None


def prune_events(rows, today):
    """(kept, dropped, malformed) for an events feed, by the last date each row states."""
    kept, dropped, malformed = [], [], []
    for row in rows:
        try:
            when = last_stated_date(row)
        except ValueError as e:
            malformed.append({"id": row.get("id"), "why": str(e)})
            kept.append(row)
            continue
        if when is None:
            malformed.append({"id": row.get("id"), "why": "no readable starts/ends date"})
            kept.append(row)
            continue
        if when < today:
            dropped.append({
                "id": row.get("id"),
                "title": row.get("title"),
                "last_date": when.isoformat(),
                "recurring": bool(row.get("recurring")),
            })
            continue
        kept.append(row)
    return kept, dropped, malformed


def self_test_events():
    """A finished single event, a live one, and a series that began in the past and runs into next year."""
    today = dt.date(2027, 1, 2)
    rows = [
        {"id": "finished-single", "title": "Over", "starts": "2026-12-10", "ends": "2026-12-20", "recurring": False},
        {"id": "live-single", "title": "Soon", "starts": "2027-01-20", "ends": "2027-01-20", "recurring": False},
        {"id": "series-running", "title": "Monthly series", "starts": "2026-12-08", "ends": "2027-06-08", "recurring": True},
        {"id": "starts-only-future", "title": "One day, no end", "starts": "2027-03-01", "ends": None, "recurring": False},
        {"id": "starts-only-past", "title": "One day, gone", "starts": "2026-11-01", "ends": None, "recurring": False},
        {"id": "undated", "title": "No dates at all", "starts": None, "ends": None},
        {"id": "broken", "title": "Not a date", "starts": "2027-13-40", "ends": None},
    ]
    kept, dropped, malformed = prune_events(rows, today)
    fails = 0

    def check(desc, got, want):
        nonlocal fails
        if got == want:
            print(f"  ok   {desc}")
        else:
            print(f"  FAIL {desc}: got {got!r}, want {want!r}")
            fails += 1

    check("a finished single event is dropped", [d["id"] for d in dropped], ["finished-single", "starts-only-past"])
    check("a live single event stays", "live-single" in [r["id"] for r in kept], True)
    check("a series that began in the past and runs into next year STAYS",
          "series-running" in [r["id"] for r in kept], True)
    check("a future start with no end stays", "starts-only-future" in [r["id"] for r in kept], True)
    check("a row with no readable date is a fault, not a keep",
          sorted(m["id"] for m in malformed), ["broken", "undated"])
    check("nothing is lost: kept + dropped == rows in", len(kept) + len(dropped), len(rows))

    print("events self-test:", "PASS" if fails == 0 else f"FAIL ({fails})")
    return 0 if fails == 0 else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="courses/index.json")
    ap.add_argument("--date", default=None, help="run date (YYYY-MM-DD); defaults to today, UTC")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--check", action="store_true",
                    help="report and exit 1 if any row is expired; write nothing")
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--self-test-events", action="store_true")
    ap.add_argument("--events", action="store_true",
                    help="prune an events feed by the last date each row states, instead of a courses feed")
    args = ap.parse_args()

    if args.self_test:
        return self_test()
    if args.self_test_events:
        return self_test_events()

    today = dt.date.fromisoformat(args.date) if args.date else dt.datetime.now(dt.timezone.utc).date()

    with open(args.file, encoding="utf-8") as f:
        feed = json.load(f)

    if args.events:
        rows = feed.get("events") or []
        kept, dropped, malformed = prune_events(rows, today)
        for m in malformed:
            print(f"FAIL {args.file}: {m['id']} - {m['why']} - a row with no readable date is a data fault, not a keep",
                  file=sys.stderr)
        if malformed:
            return 1
        if args.check:
            for d in dropped:
                print(f"FAIL finished: {d['id']} - {d['title']} - last date {d['last_date']} (run date {today})",
                      file=sys.stderr)
            if dropped:
                print(f"FAIL {args.file}: {len(dropped)} event(s) have finished", file=sys.stderr)
                return 1
            print(f"{args.file}: {len(rows)} events, none finished at {today}")
            return 0
        if not dropped:
            print(f"{args.file}: {len(rows)} events, none finished at {today}; nothing to prune")
            return 0
        for d in dropped:
            print(f"dropped: {d['id']} - {d['title']} - last date {d['last_date']}")
        if args.dry_run:
            print("--dry-run set: nothing written.")
            return 0
        feed["events"] = kept
        feed["event_prune"] = {
            "at": today.isoformat(),
            "rule": "a row whose last stated date (ends, else starts) is before the run date is dropped; a recurring series survives while it still has a date ahead of it",
            "dropped": dropped,
        }
        with open(args.file, "w", encoding="utf-8") as f:
            json.dump(feed, f, ensure_ascii=False, indent=1)
            f.write("\n")
        print(f"wrote {args.file}: {len(kept)} events (dropped {len(dropped)})")
        return 0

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
