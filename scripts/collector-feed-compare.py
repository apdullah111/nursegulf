#!/usr/bin/env python3
"""Which of two copies of a collector-owned file should be kept?

The bytes decide whether the copies are the same. The stamp decides direction, and only when the
bytes differ. That order matters: on 14 December a publish compared a 125-row courses feed against
main's 119-row one, both stamped 2026-12-14T03:35:34+02:00, and printed "both carry <stamp> -
identical". Two different files, called identical, because the comparison was on the stamp and never
on the content. A stamp is what a sweep wrote into the file; it is not the file.

So:

  * the same bytes are identical whatever the stamps say - a collector re-stamping a file it did not
    change is not a change, and a host or a branch that is a generation behind on the stamp while
    carrying the same rows is not behind;
  * when the bytes differ, the newer stamp wins;
  * when the bytes differ and the stamps do not separate them (equal, or absent on either side),
    nothing here decides. The caller is told `no-direction` and must not report the pair as identical.

Usage:
    collector-feed-compare.py OURS THEIRS     # prints one verdict line, exit code says which
    collector-feed-compare.py --self-test     # proves the verdicts above, including the replay

Output, one line, fields separated by single spaces:
    VERDICT ours_sha theirs_sha ours_stamp theirs_stamp ours_bytes theirs_bytes

Exit codes: 0 identical, 1 keep-ours, 2 take-theirs, 3 no-direction, 4 could not read a file that
was named. A missing file is not an error: pass `-` for a side that is not there, and the other side
wins by default (absent is not newer, it is absent).
"""
import hashlib
import json
import os
import sys
import tempfile

STAMP_KEYS = ("generated_at", "probe_at", "updated_at")
STAMP_BLOCKS = ("sweep", "verification")
VERDICTS = {0: "identical", 1: "keep-ours", 2: "take-theirs", 3: "no-direction"}


def sha_and_size(path):
    if path == "-":
        return None, 0
    try:
        with open(path, "rb") as fh:
            raw = fh.read()
    except OSError:
        return None, 0
    return hashlib.sha256(raw).hexdigest(), len(raw)


def stamp_of(path):
    """The newest stamp the file carries, as the publisher has always read it."""
    if path == "-":
        return ""
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception:
        return ""
    if not isinstance(data, dict):
        return ""
    for key in STAMP_KEYS:
        value = data.get(key)
        if isinstance(value, str) and value:
            return value
    for block in STAMP_BLOCKS:
        inner = data.get(block)
        if isinstance(inner, dict) and isinstance(inner.get("at"), str) and inner["at"]:
            return inner["at"]
    return ""


def compare(ours, theirs):
    ours_sha, ours_bytes = sha_and_size(ours)
    theirs_sha, theirs_bytes = sha_and_size(theirs)
    ours_stamp = stamp_of(ours)
    theirs_stamp = stamp_of(theirs)
    if ours_sha is None and theirs_sha is None:
        verdict = 0  # neither side carries it: nothing to decide, nothing to move
    elif ours_sha is None:
        verdict = 2  # absent on our side is not newer, it is absent
    elif theirs_sha is None:
        verdict = 1
    elif ours_sha == theirs_sha:
        verdict = 0
    elif theirs_stamp and (not ours_stamp or theirs_stamp > ours_stamp):
        verdict = 2
    elif ours_stamp and (not theirs_stamp or ours_stamp > theirs_stamp):
        verdict = 1
    else:
        verdict = 3
    line = " ".join([
        VERDICTS[verdict],
        (ours_sha or "-")[:12],
        (theirs_sha or "-")[:12],
        ours_stamp or "-",
        theirs_stamp or "-",
        str(ours_bytes),
        str(theirs_bytes),
    ])
    return verdict, line


def feed(rows, stamp, extra=None):
    doc = {"generated_at": stamp, "courses": [{"id": f"row-{i}"} for i in range(rows)]}
    if extra:
        doc.update(extra)
    return json.dumps(doc, indent=1) + "\n"


def self_test():
    """Every verdict, and the replay of what the stamp-only rule called identical."""
    failures = []

    def case(name, ours, theirs, want_verdict, want_line=None):
        verdict, line = compare(ours, theirs)
        ok = verdict == want_verdict
        if ok and want_line:
            for token in want_line:
                if token not in line:
                    ok = False
        print(f"  {'PASS' if ok else 'FAIL'}  {name}: {line}")
        if not ok:
            failures.append(f"{name}: wanted {VERDICTS[want_verdict]}, got {VERDICTS[verdict]}")

    with tempfile.TemporaryDirectory() as tmp:
        def write(name, text):
            path = os.path.join(tmp, name)
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(text)
            return path

        same_a = write("same-a.json", feed(119, "2026-12-14T03:35:34+02:00"))
        same_b = write("same-b.json", feed(119, "2026-12-14T03:35:34+02:00"))
        # identical bytes, but our copy carries no stamp at all: the hash decides, not the missing stamp
        unstamped = write("unstamped.json", json.dumps({"courses": [{"id": f"row-{i}"} for i in range(119)]}, indent=1) + "\n")
        stamped = write("stamped.json", json.dumps({"courses": [{"id": f"row-{i}"} for i in range(119)]}, indent=1) + "\n")
        # tonight: 125 rows against 119, the same stamp on both
        big = write("big-125.json", feed(125, "2026-12-14T03:35:34+02:00"))
        small = write("small-119.json", feed(119, "2026-12-14T03:35:34+02:00"))
        newer = write("newer.json", feed(126, "2026-12-14T05:00:00+02:00"))
        older = write("older.json", feed(118, "2026-12-13T05:00:00+02:00"))
        # a feed whose stamp is sweep.at rather than generated_at
        swept_new = write("swept-new.json", json.dumps({"sweep": {"at": "2026-12-14T05:00:00Z"}, "rows": [1]}))
        swept_old = write("swept-old.json", json.dumps({"sweep": {"at": "2026-12-13T05:00:00Z"}, "rows": [1]}))
        # no stamp at all, different bytes
        bare_a = write("bare-a.json", json.dumps({"rows": [1, 2]}))
        bare_b = write("bare-b.json", json.dumps({"rows": [1, 3]}))
        # a non-JSON collector file: bytes only
        html_a = write("a.html", "<p>one</p>")
        html_b = write("b.html", "<p>two</p>")

        case("same bytes, same stamp", same_a, same_b, 0, ["identical"])
        case("identical bytes, only one side carries a stamp", unstamped, stamped, 0, ["identical"])
        case("tonight: 125 rows against 119, equal stamps", big, small, 3, ["no-direction"])
        case("different bytes, theirs newer", big, newer, 2, ["take-theirs"])
        case("different bytes, ours newer", big, older, 1, ["keep-ours"])
        case("sweep.at separates them", swept_old, swept_new, 2, ["take-theirs"])
        case("different bytes, no stamp either side", bare_a, bare_b, 3, ["no-direction"])
        case("ours absent", "-", small, 2, ["take-theirs"])
        case("theirs absent", small, "-", 1, ["keep-ours"])
        case("neither side carries it", "-", "-", 0, ["identical"])
        case("non-JSON, same bytes", html_a, html_a, 0, ["identical"])
        case("non-JSON, different bytes", html_a, html_b, 3, ["no-direction"])

    if failures:
        print("collector-feed-compare: SELF-TEST FAILED")
        for f in failures:
            print("  " + f)
        return 1
    print("collector-feed-compare: self-test ok, 12 case(s)")
    return 0


def main(argv):
    if "--self-test" in argv:
        return self_test()
    args = [a for a in argv if not a.startswith("--")]
    if len(args) != 2:
        print(__doc__.strip().splitlines()[0], file=sys.stderr)
        print("usage: collector-feed-compare.py OURS THEIRS | --self-test", file=sys.stderr)
        return 4
    for path in args:
        if path != "-" and not os.path.exists(path):
            print(f"collector-feed-compare: no file at {path}", file=sys.stderr)
            return 4
    verdict, line = compare(args[0], args[1])
    print(line)
    return verdict


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
