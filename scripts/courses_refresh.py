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
* A LOGIN WALL ON A ROW THAT ALREADY SAYS AN ACCOUNT IS REQUIRED IS NOT A FAULT
  (main, 22 Dec 2026). A redirect whose Location is an authentication host, on a
  row whose account_required is true, is the row doing its job: the reader was
  told to expect a login. Those rows are counted, named and printed on every run,
  never passed silently. The exemption keys on the row's OWN claim, so a row that
  declares account_required false and answers with a login wall stays a finding -
  that is the one case worth a person's attention.
* Every row that answers has its link_status and link_checked rewritten from this
  sweep, exempt or not. The feed-level verification block and the row used to
  disagree: on 22 Dec the aggregate knew five rows answered 302 while the rows
  still printed a twelve-day-old 200. A card that renders the row is printing the
  row, so the row is what gets written.

Usage:
    python3 scripts/courses_refresh.py --file courses/index.json
    python3 scripts/courses_refresh.py --file courses/index.json --limit 5 --dry-run
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/122.0 Safari/537.36")
BLOCKED = {403, 406, 429, 451}
GONE = {404, 410}
# Where a login wall sends a reader. Narrow on purpose: the host has to BE an
# authentication host, not merely contain the word, and the response has to be a
# redirect - a 200 that happens to render a login form is not this shape and is
# not exempted.
AUTH_HOST_PREFIXES = ("login.", "signin.", "sign-in.", "accounts.", "auth.", "sso.", "id.")
REDIRECTS = {301, 302, 303, 307, 308}


def is_auth_location(location):
    """True when a Location header points at an authentication host."""
    if not location:
        return False
    host = (urllib.parse.urlsplit(location).hostname or "").lower()
    return any(host.startswith(pref) for pref in AUTH_HOST_PREFIXES)


class AuthWall(Exception):
    """Raised when a redirect points at an authentication host. Carries what was seen."""

    def __init__(self, code, location):
        self.code = code
        self.location = location
        super().__init__("%s -> %s" % (code, location))


class RedirectGuard(urllib.request.HTTPRedirectHandler):
    """Follow a redirect, unless it goes to an authentication host.

    NOT FOLLOWED, because following it would answer 200 with a login form and the
    sweep would call that "ok" - the same error as reading a stamp instead of the
    storage. Refusing the hop is what makes the login wall a fact this sweep can
    name, and it is deterministic: it does not depend on the publisher looping,
    blocking, or answering differently on a second request.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if is_auth_location(newurl):
            raise AuthWall(code, newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(RedirectGuard)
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
    """(state, code, location). location is the redirect target when there is one."""
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en",
    })
    try:
        with OPENER.open(req, timeout=timeout) as r:
            return "ok", r.status, None
    except AuthWall as w:
        return "login_wall", w.code, w.location
    except urllib.error.HTTPError as e:
        location = (e.headers or {}).get("Location") if e.headers else None
        if e.code in BLOCKED:
            return "blocked", e.code, location
        if e.code in GONE:
            return "gone", e.code, location
        return "unreachable", e.code, location
    except Exception:
        return "unreachable", None, None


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

    counts = {"ok": 0, "blocked": 0, "gone": 0, "unreachable": 0, "login_wall": 0}
    gone, unreachable, login_walled = [], [], []
    today = datetime.now(ZoneInfo("Africa/Cairo")).strftime("%Y-%m-%d")
    for row in rows:
        state, code, location = probe(row["url"], args.timeout)
        if state == "login_wall" and not row.get("account_required"):
            # The row promised an open link and delivered a paywall. Not exempt:
            # this is the finding the exemption exists to keep visible.
            state = "unreachable"
        counts[state] += 1
        if state == "gone":
            gone.append({"id": row["id"], "url": row["url"], "status": code})
        elif state == "unreachable":
            unreachable.append({"id": row["id"], "url": row["url"], "status": code})
        elif state == "login_wall":
            login_walled.append({"id": row["id"], "url": row["url"], "status": code,
                                 "location": location})
        # The row is written from this sweep, exempt or not. A row that gave no
        # answer at all keeps both fields: a fresh link_checked over a stale
        # link_status is the same lie as a stale date, just wearing a new one.
        if code is not None:
            row["link_status"] = code
            row["link_checked"] = today
        print(f"{state:12s} {str(code or ''):>4s}  {row['id']}")
        time.sleep(args.delay)

    # A login wall reached the server, so it counts as reached: a day when every
    # provider gates its articles must not read as a dead network.
    reached = counts["ok"] + counts["blocked"] + counts["login_wall"]
    summary = {
        "at": now,
        "rows": len(rows),
        "ok": counts["ok"],
        "blocked": counts["blocked"],
        "gone": counts["gone"],
        "unreachable": counts["unreachable"],
        "login_wall": counts["login_wall"],
        "note": ("ok means the source URL answered. It does not mean the contact hours or the "
                 "certificate wording were re-read; a row's own last_checked carries that date. "
                 "login_wall means the URL redirected to an authentication host on a row that "
                 "declares account_required true: counted and named, never silent."),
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
    if gone or unreachable or login_walled:
        feed["needs_review"] = {"at": now, "gone": gone, "unreachable": unreachable}
        if login_walled:
            feed["needs_review"]["login_walled"] = login_walled
    else:
        feed.pop("needs_review", None)
    with open(args.file, "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {args.file}: {len(feed['courses'])} rows, generated_at {now}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
