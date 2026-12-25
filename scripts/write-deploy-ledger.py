#!/usr/bin/env python3
"""Append one deploy record to guardian/deploy-ledger.jsonl.

Written by the publisher, at the end of the publish, in the same commit series as the publish
itself. The key is (source, entry, written_at) - the identity of a deploy. `at` is write time and
legitimately differs between two copies of the same record, so it is deliberately NOT in the key;
adding it would duplicate every record on every re-run.

Append only. A record that was wrong when written is still evidence of what was believed, and the
comparator on the other side reads both directions. A key already held whose fields differ outside
the key prints one line naming the key, the field and both values, keeps the first record and does
not write a second: two copies disagreeing is information, and silence is not agreement.
"""
import argparse
import json
import os
import sys

FIELDS = [
    "at", "built_at", "cases", "cf_root_before", "cf_root_tip", "cf_root_tip_at",
    "entry", "host", "items", "source", "source_subject", "written_at", "status",
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--path", required=True)
    ap.add_argument("--source", required=True)
    ap.add_argument("--entry", required=True)
    ap.add_argument("--written-at", required=True)
    ap.add_argument("--status", default="published")
    ap.add_argument("--built-at", default=None)
    ap.add_argument("--items", default=None)
    ap.add_argument("--cases", default=None)
    ap.add_argument("--cf-root-before", default=None)
    ap.add_argument("--cf-root-tip", default=None)
    ap.add_argument("--cf-root-tip-at", default=None)
    ap.add_argument("--source-subject", default=None)
    ap.add_argument("--host", default="both")
    ap.add_argument("--at", default=None)
    a = ap.parse_args()

    at = a.at or __import__("datetime").datetime.now(__import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rec = {
        "at": at,
        "built_at": a.built_at,
        "cases": a.cases,
        "cf_root_before": a.cf_root_before,
        "cf_root_tip": a.cf_root_tip,
        "cf_root_tip_at": a.cf_root_tip_at,
        "entry": a.entry,
        "host": a.host,
        "items": a.items,
        "source": a.source,
        "source_subject": a.source_subject,
        "written_at": a.written_at,
        "status": a.status,
    }
    key = (rec["source"], rec["entry"], rec["written_at"])

    os.makedirs(os.path.dirname(a.path) or ".", exist_ok=True)
    existing = []
    if os.path.exists(a.path):
        with open(a.path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    existing.append(json.loads(line))
                except json.JSONDecodeError:
                    continue

    for old in existing:
        if (old.get("source"), old.get("entry"), old.get("written_at")) == key:
            for field in FIELDS:
                if old.get(field) != rec.get(field):
                    print(
                        "ledger: key %s/%s already held; field %s differs - kept %r, this run had %r"
                        % (rec["source"][:12], rec["entry"], field, old.get(field), rec.get(field))
                    )
            print("ledger: record already held, nothing written")
            return 0

    with open(a.path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(rec, sort_keys=True, separators=(",", ":")) + "\n")
    print("ledger: appended %s %s %s" % (rec["source"][:12], rec["entry"], rec["written_at"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
