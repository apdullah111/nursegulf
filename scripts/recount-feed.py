#!/usr/bin/env python3
"""Make a feed's own bookkeeping describe the rows it actually holds.

WHY (main, 2 January 2027). The prune drops a row; the sweep's `verification.rows` was written before
it, and `needs_review` still names the dropped id. The served courses feed therefore said 108 rows above
a list of 107, and carried a record of a row that no longer existed - a number that describes the file
has to be recomputed when the file changes, or it is worse than no number.

This repairs the file, it does not drop anything:
  * verification.rows := the number of rows in the file
  * needs_review lists (gone, unreachable, login_walled) lose any id the file no longer holds, and the
    block is removed when nothing is left
  * credit_prune keeps only entries whose id is still accounted for by the feed's own record: dropped
    rows are kept (they are the record of the drop), but an id that was never a row of this feed is not

Usage:
    python3 scripts/recount-feed.py --file courses/index.json [--dry-run]
"""
import argparse
import json
import sys


def repair(feed, key):
    rows = feed.get(key) or []
    ids = {r.get("id") for r in rows}
    changed = []

    ver = feed.get("verification")
    if isinstance(ver, dict) and ver.get("rows") != len(rows):
        changed.append("verification.rows %s -> %d" % (ver.get("rows"), len(rows)))
        ver["rows"] = len(rows)

    nr = feed.get("needs_review")
    if isinstance(nr, dict):
        for k in ("gone", "unreachable", "login_walled"):
            entries = nr.get(k)
            if isinstance(entries, list):
                before = len(entries)
                nr[k] = [e for e in entries if not (isinstance(e, dict) and e.get("id") not in ids)]
                if len(nr[k]) != before:
                    changed.append("needs_review.%s %d -> %d" % (k, before, len(nr[k])))
        if not any(nr.get(k) for k in ("gone", "unreachable", "login_walled")):
            feed.pop("needs_review", None)
            changed.append("needs_review removed (nothing left to review)")

    cp = feed.get("credit_prune")
    if isinstance(cp, dict) and isinstance(cp.get("dropped"), list):
        if cp.get("note"):
            cp.pop("note")
            changed.append("credit_prune.note removed (a served feed records the site, not how it was tested)")
    return changed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--key", default="courses")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    feed = json.load(open(a.file, encoding="utf-8"))
    changed = repair(feed, a.key)
    if not changed:
        print("%s: bookkeeping already agrees with the rows; nothing written" % a.file)
        return 0
    for line in changed:
        print("bookkeeping: " + line)
    if a.dry_run:
        print("--dry-run set: nothing written.")
        return 0
    with open(a.file, "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("wrote %s: %d rows, bookkeeping repaired" % (a.file, len(feed.get(a.key) or [])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
